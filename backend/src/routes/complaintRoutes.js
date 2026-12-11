const fs = require('node:fs/promises');
const ApiError = require('../utils/apiError');
const express = require('express');
const { body } = require('express-validator');
const {
  createComplaint,
  getPublicComplaints,
  getMyComplaints,
  getDeletedComplaints,
  deleteComplaint,
} = require('../controllers/complaintController');
const upload = require('../middleware/upload');
const { protect } = require('../middleware/auth');
const validate = require('../middleware/validate');

const router = express.Router();
const reportSizeLimit = 4_000_000;
const parsePhotos = upload.fields([
  { name: 'images', maxCount: 8 },
  { name: 'image', maxCount: 1 },
]);

function parseReport(req, res, next) {
  const tooLarge = () => new ApiError(413, 'Reports must fit within 4 MB.');
  if (Number(req.headers['content-length']) > reportSizeLimit) return next(tooLarge());
  let received = 0;
  const count = chunk => { received += chunk.length; };
  req.on('data', count);
  parsePhotos(req, res, async error => {
    req.off('data', count);
    if (error?.name === 'MulterError') {
      if (error.code === 'LIMIT_FILE_SIZE') return next(tooLarge());
      if (error.code === 'LIMIT_FILE_COUNT') return next(new ApiError(400, 'Attach at most eight photos.'));
      return next(new ApiError(400, 'Invalid upload fields or too many attachments.'));
    }
    if (error) return next(error);
    if (received <= reportSizeLimit) return next();
    await Promise.allSettled(Object.values(req.files || {}).flat().map(file => fs.unlink(file.path)));
    return next(tooLarge());
  });
}

router.post(
  '/',
  protect,
  parseReport,
  [
    body('communityId').isUUID().withMessage('Refresh the report page to confirm your community.'),
    body('title').isString().bail().custom(value => [...value.trim()].length >= 5).withMessage('Title must be at least 5 characters'),
    body('description')
      .trim()
      .isLength({ min: 15 })
      .withMessage('Description must be at least 15 characters'),
    body('category').isIn(['Pothole', 'Garbage', 'Streetlight', 'Water Leakage', 'Road Damage', 'Other'])
      .withMessage('Invalid category'),
    body('latitude').isFloat({ min: -90, max: 90 }).withMessage('Invalid latitude'),
    body('longitude').isFloat({ min: -180, max: 180 }).withMessage('Invalid longitude'),
    (req, res, next) => validate(req, res, async error => {
      if (error) await Promise.allSettled(Object.values(req.files || {}).flat().map(file => fs.unlink(file.path)));
      next(error);
    }),
  ],
  createComplaint
);

router.get('/', getPublicComplaints);
router.get('/my', protect, getMyComplaints);

router.get('/deleted', protect, getDeletedComplaints);
router.delete('/:id', protect, deleteComplaint);

module.exports = router;
