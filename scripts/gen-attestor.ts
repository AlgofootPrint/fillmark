/** Generates an Ed25519 attestor key for seals. Put both lines in your server env; publish the public key. */
import { generateKeyPairSync } from "node:crypto";
const { privateKey, publicKey } = generateKeyPairSync("ed25519");
console.log(`FILLMARK_ATTESTOR_SECRET=${Buffer.from(privateKey.export({ type: "pkcs8", format: "pem" }) as string).toString("base64")}`);
console.log(`FILLMARK_ATTESTOR_PUBKEY=${publicKey.export({ type: "spki", format: "der" }).toString("base64")}`);
