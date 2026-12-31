# Encrypted Supabase password request

This change encrypts the password field in the browser before it is sent to the
same-origin Supabase login endpoint. Supabase password authentication and the
existing role/session flow remain unchanged.

## Generate a key pair locally

Run on a trusted machine (do not use an online generator):

```sh
umask 077
openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:3072 -out auth-encryption-private.pem
openssl pkey -in auth-encryption-private.pem -pubout -out auth-encryption-public.pem
```

The public key is derived and served by the login GET endpoint. Only the private
key is needed in Vercel.

## Vercel configuration

Add the following **Secret**, Production environment variable:

- Key: `AUTH_ENCRYPTION_PRIVATE_KEY`
- Value: complete contents of `auth-encryption-private.pem` (including BEGIN/END lines)

Optional key identifier:

- Key: `AUTH_ENCRYPTION_KEY_ID`
- Value: `primary`

Do not add the private key to Git, chat, screenshots, build arguments, or any
`NEXT_PUBLIC_*` variable. Keep a securely backed-up copy for controlled
rotation. After adding variables, create a new deployment. Do not enable this
code in production until the CI checks pass and the deployment is verified.

## Security limitations

RSA-OAEP with SHA-256 makes the password appear as ciphertext in the POST body.
It does not replace TLS, prevent malicious browser JavaScript/extensions from
capturing the password before encryption, or provide server-side replay
protection. Do not describe this as end-to-end authentication or as protection
against a compromised client. The GET endpoint returns only the public key.
