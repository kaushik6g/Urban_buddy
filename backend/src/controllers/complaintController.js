const { randomUUID } = require('node:crypto');
const fs = require('node:fs/promises');
const supabase = require('../config/supabase');
const asyncHandler = require('../utils/asyncHandler');
const ApiError = require('../utils/apiError');
const { uploadImages, discardUploadedPhotos, signPhotos, cleanArchivedPhotos } = require('../services/storageService');

const PUBLIC_STATUSES = ['Approved', 'In Progress', 'Resolved'];

const photoPaths = item => (item.image_urls?.length ? item.image_urls : [item.image_url]).filter(Boolean);

async function mapComplaints(items) {
  const urls = await signPhotos(items.flatMap(photoPaths));
  return items.map(item => {
    const photos = photoPaths(item).map(path => urls.get(path)).filter(Boolean);
    return {
      id: item.id,
      title: item.title,
      description: item.description,
      earnedPoints: item.earned_points,
      imageUrl: photos[0] || null,
      imageUrls: photos,
      rejectNote: item.admin_note || '',
      progressNote: item.progress_note || '',
      category: item.category,
      location: {
        latitude: item.latitude,
        longitude: item.longitude,
        address: item.address || '',
      },
      status: item.status,
      createdBy: item.created_by,
      createdAt: item.created_at,
      updatedAt: item.updated_at,
      reviewVersion: item.review_version,
    };
  });
}

const mapComplaint = async item => (await mapComplaints([item]))[0];

const createComplaint = asyncHandler(async (req, res, next) => {
  const { title, description, category, latitude, longitude, address } = req.body;

  const filesFromField = Array.isArray(req.files)
    ? req.files
    : [
        ...(req.files?.images || []),
        ...(req.files?.image || []),
      ];
  const duplicateMessage = 'You already have an open complaint with this title and category at this location.';
  const { data: duplicate, error: duplicateError } = await supabase.rpc('has_active_complaint', {
    p_reporter: req.user.id, p_title: title, p_category: category,
    p_latitude: Number(latitude), p_longitude: Number(longitude),
  });
  if (duplicateError || duplicate) {
    await Promise.allSettled(filesFromField.map(file => fs.unlink(file.path)));
    if (duplicateError) return next(new ApiError(500, duplicateError.message));
    return next(new ApiError(409, duplicateMessage));
  }

  const imageUrls = [];
  const reportId = randomUUID();
  try {
    await uploadImages(filesFromField, imageUrls);
  } catch (error) {
    await discardUploadedPhotos(imageUrls);
    await Promise.allSettled(filesFromField.map(file => fs.unlink(file.path)));
    throw error;
  }

  const record = {
    id: reportId, community_id: req.body.communityId, title, description, category,
    image_url: imageUrls[0] || '', image_urls: imageUrls,
    latitude: Number(latitude), longitude: Number(longitude),
    address: address || '', created_by: req.user.id, status: 'Pending',
  };
  let data;
  try {
    const inserted = await supabase.from('complaints').insert(record).select('*').single();
    if (inserted.error) throw inserted.error;
    data = inserted.data;
  } catch (error) {
    // Constraint errors confirm rollback. A transport failure says nothing
    // about commit order, so let the database serialize recovery with insertion.
    if (['UB001', 'UB002', 'UB003'].includes(error.code) || /^23[0-9A-Z]{3}$/.test(error.code || '')) {
      await discardUploadedPhotos(imageUrls);
      if (error.code === 'UB003') return next(new ApiError(409, 'Your community changed. Reload the report page to confirm where to submit.'));
      if (error.code === 'UB001') return next(new ApiError(409, 'Join a community before submitting a report.'));
      if (error.code === '23505' && error.message?.includes('complaints_one_active_report')) {
        return next(new ApiError(409, duplicateMessage));
      }
      throw error;
    }
    const outcome = await supabase.rpc('reconcile_report_write', { p_id: reportId });
    if (outcome.error || typeof outcome.data !== 'boolean') {
      console.error('Report write needs reconciliation', { reportId, imageUrls });
      return next(new ApiError(503, 'Submission could not be confirmed. Check your reports before retrying.'));
    }
    if (!outcome.data) {
      await discardUploadedPhotos(imageUrls);
      throw error;
    }
    const saved = await supabase.from('complaints').select('*').eq('id', reportId).single();
    if (saved.error) throw saved.error;
    data = saved.data;
  }

  return res.status(201).json({
    success: true,
    message: 'Complaint submitted and awaiting review',
    data: await mapComplaint(data),
  });
});

const parsePositiveInteger = (value, fallback) => {
  if (typeof value !== 'string' || !/^\d+$/.test(value)) {
    return fallback;
  }

  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : fallback;
};

const getPublicComplaints = asyncHandler(async (req, res, next) => {
  const page = parsePositiveInteger(req.query.page, 1);
  const limit = Math.min(parsePositiveInteger(req.query.limit, 10), 50);
  const offset = (page - 1) * limit;

  if (!Number.isSafeInteger(offset + limit)) {
    return next(new ApiError(400, 'Page is too large'));
  }

  const category = req.query.category || null;
  const requestedStatus = req.query.status || null;
  const statuses = requestedStatus && PUBLIC_STATUSES.includes(requestedStatus)
    ? [requestedStatus]
    : PUBLIC_STATUSES;

  let query = supabase
    .from('complaints')
    .select('*', { count: 'exact' })
    .in('status', statuses)
    .order('created_at', { ascending: false })
    .range(offset, offset + limit - 1);

  if (category) {
    query = query.eq('category', category);
  }

  const { data, count, error } = await query;

  if (error) {
    return next(new ApiError(500, error.message));
  }

  return res.status(200).json({
    success: true,
    data: await mapComplaints(data),
    pagination: {
      page,
      limit,
      total: count || 0,
      totalPages: Math.ceil((count || 0) / limit),
    },
  });
});

const getMyComplaints = asyncHandler(async (req, res, next) => {
  if (req.query.view === 'dashboard') {
    const { data, error } = await supabase.rpc('member_report_summary', { p_member: req.user.id });
    if (error) return next(new ApiError(500, 'Could not load dashboard counts'));
    return res.json({ success: true, data });
  }
  const summary = req.query.view === 'summary';
  const columns = summary ? 'id,title,status,category,created_at,admin_note,progress_note' : '*';
  const { data, error } = await supabase
    .from('complaints')
    .select(columns)
    .eq('created_by', req.user.id)
    .order('created_at', { ascending: false });

  if (error) {
    return next(new ApiError(500, error.message));
  }

  return res.status(200).json({
    success: true,
    data: summary ? data.map(item => ({
      id: item.id,
      title: item.title,
      status: item.status,
      category: item.category,
      createdAt: item.created_at,
      rejectNote: item.admin_note || '',
      progressNote: item.progress_note || '',
    })) : await mapComplaints(data),
  });
});

const deleteComplaint = asyncHandler(async (req, res, next) => {
  const { id } = req.params;
  if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id)) {
    return next(new ApiError(400, 'Invalid complaint ID'));
  }

  const { data, error } = await supabase.rpc('archive_complaint', {
    p_id: id,
    p_owner: req.user.id,
  });

  if (error) return next(new ApiError(500, 'Could not delete complaint'));
  if (!data) return next(new ApiError(404, 'Complaint not found'));

  await cleanArchivedPhotos().catch(error => console.error('Photo cleanup deferred', error.message));
  return res.status(204).end();
});

const getDeletedComplaints = asyncHandler(async (req, res, next) => {
  const { data, error } = await supabase
    .from('deleted_complaints')
    .select('id, title, deleted_at')
    .eq('created_by', req.user.id)
    .order('deleted_at', { ascending: false });
  if (error) return next(new ApiError(500, 'Could not load deleted complaints'));
  return res.json({ success: true, data });
});

module.exports = {
  getDeletedComplaints,
  deleteComplaint,
  createComplaint,
  getPublicComplaints,
  getMyComplaints,
  mapComplaint,
  mapComplaints,
};
