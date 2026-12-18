import * as nodeCrypto from 'node:crypto';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { Injectable } from '@nestjs/common';

const ARGON2_MEMORY_KIB = 19456;
const ARGON2_PASSES = 2;
const ARGON2_PARALLELISM = 1;
const ARGON2_TAG_LEN = 32;

type NodeArgon2Fn = (
  algorithm: 'argon2id',
  options: {
    message: string;
    nonce: Buffer;
    parallelism: number;
    memory: number;
    passes: number;
    tagLength: number;
  },
  callback: (err: Error | null, derivedKey?: Buffer) => void,
) => void;

function runArgon2id(
  message: string,
  salt: Buffer,
  memory: number,
  passes: number,
  parallelism: number,
): Promise<Buffer> {
  const argon2Fn = (nodeCrypto as unknown as { argon2: NodeArgon2Fn }).argon2;
  return new Promise((resolve, reject) => {
    argon2Fn(
      'argon2id',
      {
        message,
        nonce: salt,
        parallelism,
        memory,
        passes,
        tagLength: ARGON2_TAG_LEN,
      },
      (err: Error | null, derivedKey?: Buffer) => {
        if (err || !derivedKey) {
          reject(err ?? new Error('Argon2id derivation failed'));
          return;
        }
        resolve(derivedKey);
      },
    );
  });
}

@Injectable()
export class PasswordHashService {
  // Precomputed dummy Argon2id PHC string for constant-time unknown-user defense
  private dummyHashPromise: Promise<string> | null = null;

  async hashSecret(plaintext: string): Promise<string> {
    const salt = randomBytes(16);
    const derived = await runArgon2id(
      plaintext,
      salt,
      ARGON2_MEMORY_KIB,
      ARGON2_PASSES,
      ARGON2_PARALLELISM,
    );
    return `$argon2id$v=19$m=${ARGON2_MEMORY_KIB},t=${ARGON2_PASSES},p=${ARGON2_PARALLELISM}$${salt.toString('base64')}$${derived.toString('base64')}`;
  }

  async verifySecret(plaintext: string, storedPhc: string): Promise<boolean> {
    const parts = storedPhc.split('$');
    if (parts.length !== 6 || parts[1] !== 'argon2id' || parts[2] !== 'v=19') {
      return false;
    }

    const paramsPart = parts[3] ?? '';
    const saltB64 = parts[4] ?? '';
    const hashB64 = parts[5] ?? '';

    const match = /^m=(\d+),t=(\d+),p=(\d+)$/.exec(paramsPart);
    if (!match) {
      return false;
    }

    const memory = Number.parseInt(match[1]!, 10);
    const passes = Number.parseInt(match[2]!, 10);
    const parallelism = Number.parseInt(match[3]!, 10);
    const salt = Buffer.from(saltB64, 'base64');
    const expected = Buffer.from(hashB64, 'base64');
    if (salt.length < 8 || expected.length !== ARGON2_TAG_LEN) {
      return false;
    }

    const actual = await runArgon2id(plaintext, salt, memory, passes, parallelism);
    return actual.length === expected.length && timingSafeEqual(actual, expected);
  }

  async verifyDummy(plaintext: string): Promise<void> {
    if (!this.dummyHashPromise) {
      this.dummyHashPromise = this.hashSecret('dummy-constant-time-target-value');
    }
    const dummy = await this.dummyHashPromise;
    await this.verifySecret(plaintext, dummy).catch(() => false);
  }
}
