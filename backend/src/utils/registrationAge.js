const indiaDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Kolkata' });

// The registration route validates the calendar date before checking age.
function isRegistrationAgeAllowed(dateOfBirth, now = new Date()) {
  const today = indiaDate.format(now);
  let age = Number(today.slice(0, 4)) - Number(dateOfBirth.slice(0, 4));
  if (today.slice(5) < dateOfBirth.slice(5)) age--;
  return age >= 18 && age <= 100;
}

module.exports = { isRegistrationAgeAllowed };
