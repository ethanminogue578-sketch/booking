// The publishable key is meant to be public. Row Level Security in Supabase
// decides what it can do. Never put a secret or service_role key in this file.
window.APP_CONFIG = {
  supabaseUrl: 'https://yyaesfrmoifomyjccbxl.supabase.co',
  supabaseKey: 'sb_publishable_AFPDC9tqpw8y5fOePDYvNw_32qibXcZ',
  emailDomain: 'accesscreative.ac.uk',
  // These mirror the database rules (function check_booking). Change both together.
  daysAhead: 14,
  maxUpcoming: 5,
};
