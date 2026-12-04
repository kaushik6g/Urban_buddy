const supabase = require('../config/supabase');
const asyncHandler = require('../utils/asyncHandler');
const ApiError = require('../utils/apiError');
const { APPROVAL_POINTS } = require('../utils/points');
const { mapComplaint } = require('./complaintController');

const ADMIN_ALLOWED_STATUS = ['Approved', 'In Progress', 'Resolved', 'Rejected'];

async function communityComplaints(adminId) {
  const { data: admin, error } = await supabase.from('users')
    .select('community_id').eq('id', adminId).eq('role', 'admin').maybeSingle();
  if (error) throw error;
  if (!admin?.community_id) throw new ApiError(403, 'Community administrator required');
  return { query: supabase.from('complaints').select('*, users!inner(name,email,community_id)')
    .eq('community_id', admin.community_id) };
}

const getAllComplaints = asyncHandler(async (req, res, next) => {
  const { query } = await communityComplaints(req.user.id);
  const { data, error } = await query
    .order('created_at', { ascending: false });

  if (error) {
    return next(new ApiError(500, error.message));
  }

  return res.status(200).json({
    success: true,
    data: await Promise.all(data.map(async (item) => ({
      ...await mapComplaint(item),
      createdByUser: item.users
        ? {
            name: item.users.name,
            email: item.users.email,
          }
        : null,
    }))),
  });
});

const getDashboard = asyncHandler(async (req, res) => {
  const { data, error } = await supabase.rpc('community_dashboard', { p_admin: req.user.id });
  if (error) throw error;
  if (!data) throw new ApiError(403, 'Community administrator required');
  const recent = await Promise.all(data.recent.map(mapComplaint));
  res.json({ data: { stats: data.stats, recent } });
});

function reviewComplaint(decision) {
  return asyncHandler(async (req, res, next) => {
    const { query } = await communityComplaints(req.user.id);
    const { data: complaint, error } = await query.eq('id', req.params.id).maybeSingle();
    if (error) throw error;
    if (!complaint) return next(new ApiError(404, 'Complaint not found'));

    const { status: requestedStatus, note: rejectionNote, progressNote } = req.body || {};
    const status = decision || requestedStatus;
    const note = String(decision === 'Rejected' ? rejectionNote || '' : progressNote || '').trim();
    if (!ADMIN_ALLOWED_STATUS.includes(status) || ((!decision || decision === 'Rejected') && !note)) {
      return next(new ApiError(400, 'Valid status and review comment required'));
    }
    const version = req.body?.reviewVersion;
    if (!Number.isInteger(version) || version !== complaint.review_version) {
      return next(new ApiError(409, 'Complaint changed. Refresh before reviewing.'));
    }
    const eligible = decision ? complaint.status === 'Pending'
      : complaint.status !== 'Pending' && complaint.status !== 'Rejected';
    if (!eligible) return next(new ApiError(400, 'This decision is unavailable for the current status'));

    const result = await supabase.rpc('review_versioned_complaint', {
      p_admin: req.user.id, p_report: complaint.id, p_expected: complaint.status,
      p_status: status, p_note: note, p_version: version,
    }).maybeSingle();
    if (result.error) throw result.error;
    if (!result.data) return next(new ApiError(409, 'Complaint changed. Refresh before reviewing.'));
    const message = decision === 'Approved' ? `Complaint approved. ${APPROVAL_POINTS} points awarded.`
      : decision === 'Rejected' ? 'Complaint rejected' : 'Complaint status updated';
    return res.json({ success: true, message, data: await mapComplaint(result.data) });
  });
}

const approveComplaint = reviewComplaint('Approved');
const rejectComplaint = reviewComplaint('Rejected');
const updateComplaintStatus = reviewComplaint();

const getMyCommunity = asyncHandler(async (req, res, next) => {
  const { data: user, error: userError } = await supabase
    .from('users')
    .select('id, community_id')
    .eq('id', req.user.id)
    .single();

  if (userError) {
    return next(new ApiError(500, userError.message));
  }

  if (!user.community_id) {
    return res.status(200).json({
      success: true,
      data: null,
    });
  }

  const { data: community, error: communityError } = await supabase
    .from('communities')
    .select('id, name, code, created_at')
    .eq('id', user.community_id)
    .single();

  if (communityError) {
    return next(new ApiError(500, communityError.message));
  }

  return res.status(200).json({
    success: true,
    data: community,
  });
});

module.exports = {
  getAllComplaints,
  getDashboard,
  approveComplaint,
  rejectComplaint,
  updateComplaintStatus,
  getMyCommunity,
};
