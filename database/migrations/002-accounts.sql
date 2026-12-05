CREATE TABLE IF NOT EXISTS staff_auth (user_id text PRIMARY KEY REFERENCES users,totp text NOT NULL,last_step bigint NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS document_reminders(driver text REFERENCES drivers,kind text NOT NULL,expires date NOT NULL,PRIMARY KEY(driver,kind,expires));
CREATE TABLE IF NOT EXISTS messages(id bigserial PRIMARY KEY,booking text NOT NULL REFERENCES bookings,author text NOT NULL REFERENCES users,body text NOT NULL,at timestamptz NOT NULL DEFAULT now());
