const express = require('express');
const { body } = require('express-validator');
const { getProfile, getLeaderboard, joinCommunity } = require('../controllers/userController');
const { protect } = require('../middleware/auth');
const validate = require('../middleware/validate');

const router = express.Router();

router.get('/updates', protect, require('../utils/asyncHandler')(async (req, res) => {
  if (req.query.paged === '1') {
    const before = req.query.before;
    if (before !== undefined && (typeof before !== 'string' || !/^[1-9]\d*$/.test(before) || !Number.isSafeInteger(Number(before)))) {
      return res.status(400).json({ message: 'Invalid activity cursor.' });
    }
    const { data, error } = await require('../config/supabase').rpc('member_activity_page', {
      p_user: req.user.id, p_before: before ?? null,
    });
    if (error) throw error;
    return res.json({ data: data.slice(0, 3), hasMore: data.length > 3 });
  }
  const { data, error } = await require('../config/supabase').from('complaint_updates')
    .select('id,complaint_id,title,status,note,points_change,created_at').eq('user_id', req.user.id).order('id', { ascending: false });
  if (error) throw error;
  res.json({ data });
}));
router.patch('/profile', protect,
  body('name').isString().bail().trim().isLength({ min: 1, max: 80 }).withMessage('Enter a name of 1 to 80 characters'),
  validate, require('../utils/asyncHandler')(async (req, res) => {
    const { data, error } = await require('../config/supabase').from('users')
      .update({ name: req.body.name }).eq('id', req.user.id).select('name').single();
    if (error) throw error;
    res.json({ data });
  }));
router.get('/profile', protect, getProfile);
router.get('/leaderboard', protect, getLeaderboard);
router.post(
	'/join-community',
	protect,
	[body('code').trim().notEmpty().withMessage('Community code is required'), validate],
	joinCommunity
);

module.exports = router;
