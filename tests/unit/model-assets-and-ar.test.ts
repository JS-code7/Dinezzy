import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { EXPECTED_TRIPO_MODELS, inspectLocalTripoModels } from '@/lib/model-assets';

describe('Tripo 3D Model Registry Integrity', () => {
  it('registers the three expected Tripo food models', () => {
    const names = EXPECTED_TRIPO_MODELS.map((m) => m.filename);
    expect(names).toEqual([
      'paneer-tikka.glb',
      'margherita-pizza.glb',
      'brownie-vanilla-ice-cream.glb',
    ]);
  });

  it('never fakes missing .glb files or enables AR when files do not exist', () => {
    const emptyDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sre-models-empty-'));
    try {
      const results = inspectLocalTripoModels(emptyDir);
      expect(results).toHaveLength(3);
      for (const r of results) {
        expect(r.existsLocally).toBe(false);
        expect(r.activeModelUrl).toBeNull();
        expect(r.is3dEnabled).toBe(false);
        expect(r.arEnabled).toBe(false);
        expect(r.verificationStatus).toBe('missing');
      }
    } finally {
      fs.rmSync(emptyDir, { recursive: true, force: true });
    }
  });

  it('marks a real non-empty .glb file as locally verified', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sre-models-one-'));
    try {
      fs.writeFileSync(path.join(tmpDir, 'paneer-tikka.glb'), Buffer.from('glTF'));
      const results = inspectLocalTripoModels(tmpDir);
      const paneer = results.find((r) => r.filename === 'paneer-tikka.glb');
      const pizza = results.find((r) => r.filename === 'margherita-pizza.glb');
      expect(paneer?.existsLocally).toBe(true);
      expect(paneer?.activeModelUrl).toBe('/models/paneer-tikka.glb');
      expect(paneer?.is3dEnabled).toBe(true);
      expect(paneer?.verificationStatus).toBe('verified');
      expect(pizza?.existsLocally).toBe(false);
      expect(pizza?.is3dEnabled).toBe(false);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
