import { isLoggedIn, isPassword, loginCookie, passwordIsSet } from './_auth.js';

// GET: is this browser logged in? POST { password }: log in.
export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'GET') return res.status(200).json({ loggedIn: isLoggedIn(req), passwordIsSet: passwordIsSet() });
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  if (!passwordIsSet()) return res.status(503).json({ error: 'No password is set for the portal yet' });

  const password = req.body?.password;
  if (!isPassword(password)) {
    await new Promise(r => setTimeout(r, 1000)); // slows down guessing
    return res.status(401).json({ error: 'Wrong password' });
  }
  res.setHeader('Set-Cookie', loginCookie());
  return res.status(200).json({ loggedIn: true });
}
