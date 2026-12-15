import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { PERSONAL_SHOP_CATALOG } from '../shopCatalog';

describe('shopCatalog <-> SQL migration 008 sync', () => {
  const sqlPath = path.resolve(
    process.cwd(),
    'supabase/migrations/008_visualizer_fx_shop.sql',
  );
  const sql = fs.readFileSync(sqlPath, 'utf8');

  it('includes every shop category in user_purchases_category_check', () => {
    const categories = new Set(PERSONAL_SHOP_CATALOG.map((item) => item.category));
    for (const category of categories) {
      expect(sql).toContain(`'${category}'`);
    }
  });

  it('includes every PERSONAL_SHOP_CATALOG item and 24h cost in purchase_shop_item', () => {
    for (const item of PERSONAL_SHOP_CATALOG) {
      const expectedBranch = `when p_category = '${item.category}' and clean_item_id = '${item.id}' then ${item.cost24h}`;
      expect(sql).toContain(expectedBranch);
    }
  });
});
