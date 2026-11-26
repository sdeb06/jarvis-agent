export interface Env {
  ENVIRONMENT: string;
  USER_TIMEZONE: string;
  GEMINI_DEFAULT_MODEL: string;
  GEMINI_FALLBACK_MODEL: string;
  GROQ_WHISPER_MODEL: string;
  JARVIS_API_KEY: string;
  DATABASE_URL: string;
  GEMINI_API_KEY: string;
  GROQ_API_KEY: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  GOOGLE_REFRESH_TOKEN?: string;
}
