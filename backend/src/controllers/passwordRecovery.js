const crypto = require('node:crypto');
const bcrypt = require('bcryptjs');
const db = require('../config/supabase');
const env = require('../config/env');
const ApiError = require('../utils/apiError');
const asyncHandler = require('../utils/asyncHandler');

function digest(code) {
  return crypto.createHmac('sha256', env.jwtSecret).update('urbanbuddy-recovery:' + code).digest('hex');
}
function code(prefix, bytes) {
  return prefix + '-' + crypto.randomBytes(bytes).toString('hex').toUpperCase().match(/.{4}/g).join('-');
}
const backupAlphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function backupCode() {
  return Array.from(crypto.randomBytes(10), byte => backupAlphabet[byte % 32]).join('');
}
function reply(res, values) {
  return res.set('Cache-Control', 'no-store').json(values);
}
async function confirmPassword(req) {
  const { data, error } = await db.from('users').select('id,password,password_version,role,community_id')
    .eq('id', req.user.id).single();
  if (error) throw error;
  if (data.password_version !== (req.user.passwordVersion ?? 0) || !await bcrypt.compare(req.body.currentPassword, data.password)) {
    throw new ApiError(403, 'Check your current password and try again.');
  }
  return data;
}
async function save(user, changes) {
  let query = db.from('users').update(changes)
    .eq('id', user.id).eq('password_version', user.password_version)
    .eq('role', user.role);
  query = user.community_id ? query.eq('community_id', user.community_id) : query.is('community_id', null);
  const { data, error } = await query.select('id').maybeSingle();
  if (error) throw error;
  if (!data) throw new ApiError(409, 'Your account changed. Sign in and try again.');
}
const generateCodes = asyncHandler(async (req,res) => {
  const user = await confirmPassword(req);
  const codes = Array.from({ length: 5 }, backupCode);
  await save(user, { backup_code_hashes: codes.map(digest),
    recovery_community: user.role === 'user' ? user.community_id : null,
    password_reset_digest: null, password_reset_expires_at: null, recovery_attempts: 0 });
  reply(res,{ codes });
});
const changePassword = asyncHandler(async (req,res) => {
  const user = await confirmPassword(req);
  await save(user, { password: await bcrypt.hash(req.body.password,10), password_version: user.password_version+1,
    password_reset_digest:null, password_reset_expires_at:null });
  reply(res,{success:true});
});
const issueMemberCode = asyncHandler(async (req,res) => {
  const admin = await confirmPassword(req);
  const temporary = code('T',6);
  const { data,error } = await db.rpc('issue_member_recovery', { p_admin:admin.id, p_member:req.body.memberId,
    p_digest:digest(temporary), p_version:admin.password_version });
  if (error) throw error;
  if (!data) throw new ApiError(403,'This member has not enabled recovery with your community.');
  reply(res,{code:temporary});
});
const resetPassword = asyncHandler(async (req,res) => {
  const input = req.body.code.trim().toUpperCase().replace(/[\s-]/g,'');
  const shortBackup = /^[A-HJ-NP-Z2-9]{10}$/.test(input);
  const temporary = /^T[0-9A-F]{12}$/.test(input);
  const email = req.body.email.trim().toLowerCase();
  const invalid = () => new ApiError(400,'The email or code is incorrect, expired, or already used.');
  if (!shortBackup && !temporary && !/^B[0-9A-F]{32}$/.test(input)) throw invalid();
  if (shortBackup) {
    const account = crypto.createHmac('sha256', env.jwtSecret).update('backup-limit:' + email).digest('hex');
    const { data: attempt, error } = await db.rpc('reserve_login_attempt', {
      p_account: account, p_ticket: crypto.randomUUID(),
    }).single();
    if (error || !attempt) throw new ApiError(503, 'Recovery is temporarily unavailable.');
    if (attempt.wait_seconds > 0) {
      res.set('Retry-After', String(attempt.wait_seconds));
      throw new ApiError(429, `Too many recovery attempts. Try again in ${attempt.wait_seconds} seconds.`);
    }
  }
  const canonical = shortBackup ? input : input[0] + '-' + input.slice(1).match(/.{4}/g).join('-');
  const { data,error } = await db.rpc('consume_account_code', { p_email:email,
    p_digest:digest(canonical), p_temporary:temporary, p_password:await bcrypt.hash(req.body.password,10) });
  if (error) throw error;
  if (!data) throw invalid();
  reply(res,{success:true});
});
module.exports = { generateCodes, changePassword, issueMemberCode, resetPassword };
