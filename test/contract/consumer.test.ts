import { beforeAll } from 'vitest';
import { describeConsumerContract } from '../support/contract.ts';
import { useFakeTech } from '../support/fake-tech.ts';
import type { Factory } from '../support/scenarios.ts';

let factory: Factory;

beforeAll(async () => {
    useFakeTech();
    factory = (await import('../../src/global.ts')).default;
});

describeConsumerContract(() => factory);
