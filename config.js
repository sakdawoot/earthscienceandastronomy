// config.js
const SUPABASE_CONFIG = {
  URL: 'https://yylpboqpssnqgwbiajhs.supabase.co',
  ANON_KEY: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Inl5bHBib3Fwc3NucWd3YmlhamhzIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTYwODM3ODcsImV4cCI6MjExMTY1OTc4N30.t5Q6Fm9bZmG--ShBnBxlbfo_MaHS01Z_K6bI4kGGpFg',
  BUCKET: 'exam-assets'
};

// สร้าง Supabase Client ใช้งานร่วมกันทั้งระบบ
const sb = window.supabase.createClient(SUPABASE_CONFIG.URL, SUPABASE_CONFIG.ANON_KEY);