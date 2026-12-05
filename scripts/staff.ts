import { initialise, closeDB, tx, uid, passhash, secret } from '../services/db.ts';
import { newTOTP } from '../services/mfa.ts';
import { seed } from '../services/seed.ts';
import { adminPerms } from '../packages/domain.ts';
const [role, login, name] = process.argv.slice(2);
if (!Object.hasOwn(adminPerms, role) || !login?.includes('@') || !name)
  throw Error('Usage: npm run staff -- <role> <test-email> "Display name"');
await initialise();
await seed();
const id = uid(),
  password = secret(),
  totp = newTOTP();
await tx(async (d) => {
  await d.query('INSERT INTO users(id,role,login,name,password) VALUES($1,$2,$3,$4,$5)', [
    id,
    role,
    login.toLowerCase(),
    name,
    passhash(password),
  ]);
  await d.query('INSERT INTO staff_auth(user_id,totp) VALUES($1,$2)', [id, totp]);
});
console.log(
  'Private local setup. Store these values in your password manager.\nLogin: ' +
    login +
    '\nPassword: ' +
    password +
    '\nAuthenticator setup key: ' +
    totp,
);
await closeDB();
