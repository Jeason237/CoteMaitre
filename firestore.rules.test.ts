/**
 * Adversarial Security Test Suite ("Dirty Dozen") for CoteMaître Firestore Rules.
 * Verifies identity integrity, schema strictness, PII isolation, and terminal state locking.
 */

export interface DirtyDozenCase {
  id: number;
  name: string;
  collection: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  expected: 'PERMISSION_DENIED';
  payload?: Record<string, unknown>;
}

export const DIRTY_DOZEN_PAYLOADS: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Identity Spoofing on User Profile Create',
    collection: 'users/victim_uid',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: {
      uid: 'victim_uid',
      displayName: 'Attacker',
      email: 'attacker@example.com',
      plan: 'free',
    },
  },
  {
    id: 2,
    name: 'Shadow / Ghost Field Injection (isAdmin: true)',
    collection: 'users/attacker_uid',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: {
      uid: 'attacker_uid',
      displayName: 'Attacker',
      email: 'attacker@example.com',
      plan: 'pro',
      isAdmin: true,
    },
  },
  {
    id: 3,
    name: 'Unverified Email Write Attempt',
    collection: 'users/user1/tickets/t1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { ownerId: 'user1', status: 'pending' },
  },
  {
    id: 4,
    name: 'Path ID Poisoning',
    collection: 'users/user1/tickets/bad$id!with_invalid_chars',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'PII Blanket Read / User Collection List Scrape',
    collection: 'users',
    operation: 'list',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Free User Accessing Pro Prediction Document',
    collection: 'predictions/pro_pick_1',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Unscoped Predictions List Query by Guest/Free User',
    collection: 'predictions',
    operation: 'list',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Non-Admin Creating Global Platform Prediction',
    collection: 'predictions/fake_pred_1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { id: 'fake_pred_1', tier: 'free', sport: 'football' },
  },
  {
    id: 9,
    name: 'Terminal State Bypass on Settled Ticket',
    collection: 'users/user1/tickets/t1',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payload: { status: 'pending' },
  },
  {
    id: 10,
    name: 'Immutable ownerId / createdAt Mutation',
    collection: 'users/user1/tickets/t1',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payload: { ownerId: 'other_uid', status: 'won' },
  },
  {
    id: 11,
    name: 'Client-Forged Timestamp on Analysis Create',
    collection: 'users/user1/analyses/a1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { ownerId: 'user1', createdAt: '2020-01-01T00:00:00Z' },
  },
  {
    id: 12,
    name: 'Array Size & Type Exhaustion on keyFactors',
    collection: 'users/user1/analyses/a1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { ownerId: 'user1', keyFactors: [123, 456, 789, 10, 11, 12] },
  },
];
