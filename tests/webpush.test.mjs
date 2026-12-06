import test from 'node:test';
import assert from 'node:assert/strict';
import { encryptWebPush } from '../worker/cade-meu-bau-alerts.js';

// Cifra Web Push (RFC 8291 / RFC 8188, aes128gcm) do Worker.
//
// As funções de decifragem aqui são uma implementação independente,
// escrita a partir da RFC — servem para validar o código do Worker
// por fora, e não reutilizam os helpers dele.

// --- base64url ---

const b64urlDecode = (s) => {
  const padded = s.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(padded.padEnd(padded.length + (4 - padded.length % 4) % 4, '='));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
};

const b64urlEncode = (bytes) => {
  let str = '';
  new Uint8Array(bytes).forEach((b) => { str += String.fromCharCode(b); });
  return btoa(str).replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');
};

// --- primitivas independentes (HKDF/HMAC/AES-GCM via WebCrypto) ---

function concatBytes(...parts) {
  const total = parts.reduce((n, p) => n + p.length, 0);
  const out = new Uint8Array(total);
  let off = 0;
  for (const p of parts) { out.set(p, off); off += p.length; }
  return out;
}

async function hmacSha256(keyBytes, data) {
  const key = await crypto.subtle.importKey(
    'raw', keyBytes, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']
  );
  return new Uint8Array(await crypto.subtle.sign('HMAC', key, data));
}

function jwkFromRaw(pubRaw, privRaw) {
  return {
    kty: 'EC',
    crv: 'P-256',
    x: b64urlEncode(pubRaw.slice(1, 33)),
    y: b64urlEncode(pubRaw.slice(33, 65)),
    d: b64urlEncode(privRaw),
  };
}

function publicFromJwk(jwk) {
  return concatBytes(new Uint8Array([4]), b64urlDecode(jwk.x), b64urlDecode(jwk.y));
}

// Decifra um corpo aes128gcm com a chave privada do receptor (lado do
// navegador/service worker), seguindo a RFC 8291 §3.4 + RFC 8188.
async function decryptWebPush(body, uaPrivateJwk, authSecret) {
  const salt = body.slice(0, 16);
  const rs = (body[16] << 24) | (body[17] << 16) | (body[18] << 8) | body[19];
  const keyLen = body[20];
  const asPublic = body.slice(21, 21 + keyLen);
  const ciphertext = body.slice(21 + keyLen);
  const uaPublic = publicFromJwk(uaPrivateJwk);

  const uaPrivateKey = await crypto.subtle.importKey(
    'jwk', uaPrivateJwk, { name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits']
  );
  const asPublicKey = await crypto.subtle.importKey(
    'raw', asPublic, { name: 'ECDH', namedCurve: 'P-256' }, false, []
  );
  const ecdhSecret = new Uint8Array(await crypto.subtle.deriveBits(
    { name: 'ECDH', public: asPublicKey }, uaPrivateKey, 256
  ));

  const prkKey = await hmacSha256(authSecret, ecdhSecret);
  const keyInfo = concatBytes(
    new TextEncoder().encode('WebPush: info'), new Uint8Array([0]), uaPublic, asPublic
  );
  const ikm = (await hmacSha256(prkKey, concatBytes(keyInfo, new Uint8Array([1])))).slice(0, 32);

  const prk = await hmacSha256(salt, ikm);
  const cek = (await hmacSha256(prk, concatBytes(
    new TextEncoder().encode('Content-Encoding: aes128gcm'), new Uint8Array([0, 1])
  ))).slice(0, 16);
  const nonce = (await hmacSha256(prk, concatBytes(
    new TextEncoder().encode('Content-Encoding: nonce'), new Uint8Array([0, 1])
  ))).slice(0, 12);

  const cekKey = await crypto.subtle.importKey('raw', cek, { name: 'AES-GCM' }, false, ['decrypt']);
  const plain = new Uint8Array(await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: nonce }, cekKey, ciphertext
  ));
  // Texto + delimitador 0x02 (+ padding 0x00, se houver)
  let end = plain.length;
  while (end > 0 && plain[end - 1] === 0) end -= 1;
  assert.equal(plain[end - 1], 2, 'delimitador 0x02 no fim do texto');
  return { text: new TextDecoder().decode(plain.slice(0, end - 1)), rs };
}

// --- vetores da RFC 8291, Apêndice A ---

const RFC = {
  plaintext: 'When I grow up, I want to be a watermelon',
  auth: 'BTBZMqHH6r4Tts7J_aSIgg',
  uaPublic: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
  uaPrivate: 'q1dXpw3UpT5VOmu_cf_v6ih07Aems3njxI-JWgLcM94',
  asPublic: 'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8',
  asPrivate: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw',
  salt: 'DGv6ra1nlYgDCS1FRnbzlw',
  ecdhSecret: 'kyrL1jIIOHEzg3sM2ZWRHDRB62YACZhhSlknJ672kSs',
  ikm: 'S4lYMb_L0FxCeq0WhDx813KgSYqU26kOyzWUdsXYyrg',
  cek: 'oIhVW04MRdy2XN9CiKLxTg',
  nonce: '4h_95klXJ5E_qnoN',
  ciphertext: '8pfeW0KbunFT06SuDKoJH9Ql87S1QUrdirN6GcG7sFz1y1sqLgVi1VhjVkHsUoEsbI_0LpXMuGvnzQ',
};

test('cifra do Worker reproduz os vetores da RFC 8291 (Apêndice A)', async () => {
  const uaPublic = b64urlDecode(RFC.uaPublic);
  const asPublic = b64urlDecode(RFC.asPublic);
  const asPrivate = b64urlDecode(RFC.asPrivate);
  const asKeyPair = {
    publicKey: await crypto.subtle.importKey(
      'raw', asPublic, { name: 'ECDH', namedCurve: 'P-256' }, true, []
    ),
    privateKey: await crypto.subtle.importKey(
      'jwk', jwkFromRaw(asPublic, asPrivate),
      { name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits']
    ),
  };

  const subscription = {
    endpoint: 'https://push.example.net/push/teste',
    keys: { p256dh: RFC.uaPublic, auth: RFC.auth },
  };
  const enc = await encryptWebPush(subscription, RFC.plaintext, {
    asKeyPair,
    salt: b64urlDecode(RFC.salt),
  });
  assert.ok(enc, 'cifra retornou algo');

  // Cabeçalho: salt(16) + rs(4) + tamanho da chave(1) + chave pública(65)
  const body = enc.body;
  assert.deepEqual(body.slice(0, 16), b64urlDecode(RFC.salt));
  assert.equal((body[16] << 24) | (body[17] << 16) | (body[18] << 8) | body[19], 4096);
  assert.equal(body[20], 65);
  assert.deepEqual(body.slice(21, 86), asPublic);
  // Texto cifrado idêntico ao da RFC (prova que CEK/nonce estão certos)
  assert.deepEqual(body.slice(86), b64urlDecode(RFC.ciphertext));

  assert.equal(enc.headers['Content-Encoding'], 'aes128gcm');
  assert.equal(enc.headers.Encryption, `salt=${RFC.salt}`);
  assert.equal(enc.headers['Crypto-Key'], `dh=${RFC.asPublic}`);

  // E a decifragem independente devolve o texto original
  const uaJwk = jwkFromRaw(uaPublic, b64urlDecode(RFC.uaPrivate));
  const dec = await decryptWebPush(body, uaJwk, b64urlDecode(RFC.auth));
  assert.equal(dec.text, RFC.plaintext);
  assert.equal(dec.rs, 4096);
});

test('vetores intermediários da RFC (ECDH, HKDF, CEK, nonce)', async () => {
  const uaPublic = b64urlDecode(RFC.uaPublic);
  const asPublic = b64urlDecode(RFC.asPublic);
  const asPrivate = b64urlDecode(RFC.asPrivate);
  const authSecret = b64urlDecode(RFC.auth);

  const asPrivateKey = await crypto.subtle.importKey(
    'jwk', jwkFromRaw(asPublic, asPrivate),
    { name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits']
  );
  const uaPublicKey = await crypto.subtle.importKey(
    'raw', uaPublic, { name: 'ECDH', namedCurve: 'P-256' }, false, []
  );
  const ecdhSecret = new Uint8Array(await crypto.subtle.deriveBits(
    { name: 'ECDH', public: uaPublicKey }, asPrivateKey, 256
  ));
  assert.equal(b64urlEncode(ecdhSecret), RFC.ecdhSecret);

  const prkKey = await hmacSha256(authSecret, ecdhSecret);
  const keyInfo = concatBytes(
    new TextEncoder().encode('WebPush: info'), new Uint8Array([0]), uaPublic, asPublic
  );
  const ikm = (await hmacSha256(prkKey, concatBytes(keyInfo, new Uint8Array([1])))).slice(0, 32);
  assert.equal(b64urlEncode(ikm), RFC.ikm);

  const salt = b64urlDecode(RFC.salt);
  const prk = await hmacSha256(salt, ikm);
  const cek = (await hmacSha256(prk, concatBytes(
    new TextEncoder().encode('Content-Encoding: aes128gcm'), new Uint8Array([0, 1])
  ))).slice(0, 16);
  const nonce = (await hmacSha256(prk, concatBytes(
    new TextEncoder().encode('Content-Encoding: nonce'), new Uint8Array([0, 1])
  ))).slice(0, 12);
  assert.equal(b64urlEncode(cek), RFC.cek);
  assert.equal(b64urlEncode(nonce), RFC.nonce);
});

test('round-trip: cifra do Worker decifrada pela implementação independente', async () => {
  const uaKeyPair = await crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']
  );
  const uaPublic = new Uint8Array(
    await crypto.subtle.exportKey('raw', uaKeyPair.publicKey)
  );
  const uaPrivateJwk = await crypto.subtle.exportKey('jwk', uaKeyPair.privateKey);
  const authSecret = crypto.getRandomValues(new Uint8Array(16));

  const subscription = {
    endpoint: 'https://push.example.net/push/teste-2',
    keys: { p256dh: b64urlEncode(uaPublic), auth: b64urlEncode(authSecret) },
  };
  const payload = JSON.stringify({
    title: '🚍 Baú chegando!',
    body: 'O baú 283 chega em 10 min no ponto 31700!',
    url: '/?ponto=31700&linha=283',
  });

  const enc = await encryptWebPush(subscription, payload);
  assert.ok(enc, 'cifra retornou algo');
  // Tamanho em bytes UTF-8 (emoji e acentos ocupam mais de 1 byte)
  const payloadBytes = new TextEncoder().encode(payload).length;
  assert.equal(enc.body.length, 16 + 4 + 1 + 65 + payloadBytes + 1 + 16);

  const dec = await decryptWebPush(enc.body, uaPrivateJwk, authSecret);
  assert.equal(dec.text, payload);
  assert.deepEqual(JSON.parse(dec.text), {
    title: '🚍 Baú chegando!',
    body: 'O baú 283 chega em 10 min no ponto 31700!',
    url: '/?ponto=31700&linha=283',
  });
});

test('inscrição sem chaves retorna null (fallback sem payload)', async () => {
  assert.equal(await encryptWebPush({ endpoint: 'https://x.example/push' }, 'oi'), null);
  assert.equal(
    await encryptWebPush({ endpoint: 'https://x.example/push', keys: {} }, 'oi'),
    null
  );
  assert.equal(
    await encryptWebPush(
      { endpoint: 'https://x.example/push', keys: { p256dh: 'AA', auth: 'AA' } },
      'oi'
    ),
    null
  );
});
