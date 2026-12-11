// Funciones para creación y verificación del Token
import jwt from "jsonwebtoken";
import { KEY_SECRET, sessionTtlMs } from "../config.js";

export function createAccessToken(payload, ttlMs = sessionTtlMs) {
  return new Promise((resolve, reject) => {
    jwt.sign(
      payload,
      KEY_SECRET,
      {
        expiresIn: Math.floor(ttlMs / 1000),
      },
      (err, token) => {
        if (err) return reject(err);
        resolve(token);
      }
    );
  });
}

export function verifyAccessToken(token) {
  return new Promise((resolve, reject) => {
    jwt.verify(token, KEY_SECRET, (err, decoded) => {
      if (err) return reject(err);
      resolve(decoded);
    });
  });
}
