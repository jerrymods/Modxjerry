import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { createClient } from '@supabase/supabase-js';

async function seed() {
  const supabaseUrl = process.env.SUPABASE_URL;
  const supabaseKey = process.env.SUPABASE_SERVICE_KEY;
  const ownerUsername = process.env.OWNER_USERNAME?.trim().toLowerCase();
  const ownerPassword = process.env.OWNER_PASSWORD;

  if (!supabaseUrl || !supabaseKey) {
    console.error('Missing SUPABASE_URL or SUPABASE_SERVICE_KEY environment variables.');
    process.exit(1);
  }

  if (!ownerUsername || !ownerPassword) {
    console.error('Missing OWNER_USERNAME or OWNER_PASSWORD environment variables.');
    process.exit(1);
  }

  const supabase = createClient(supabaseUrl, supabaseKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // 1. Ensure default panel exists
  let { data: defaultPanel } = await supabase
    .from('panels')
    .select('*')
    .eq('is_default', true)
    .maybeSingle();

  if (!defaultPanel) {
    const { data: createdPanel, error: panelError } = await supabase
      .from('panels')
      .insert({
        name: 'Jerry ModX Primary',
        slug: 'default',
        accent_color: '#00f3ff',
        status: 'active',
        is_default: true,
        created_by: ownerUsername,
      })
      .select()
      .single();
    if (panelError) throw panelError;
    defaultPanel = createdPanel;
  }

  await supabase.from('panel_settings').upsert({ panel_id: defaultPanel.id }, { onConflict: 'panel_id' });

  // 2. Create or update initial owner account
  const passwordHash = await bcrypt.hash(ownerPassword, 12);
  const { data: existingOwner } = await supabase
    .from('staff')
    .select('id')
    .eq('username', ownerUsername)
    .maybeSingle();

  if (existingOwner) {
    const { error } = await supabase
      .from('staff')
      .update({ password_hash: passwordHash, role: 'owner', status: 'active' })
      .eq('id', existingOwner.id);
    if (error) throw error;
    console.log(`Updated owner account: ${ownerUsername}`);
  } else {
    const { error } = await supabase.from('staff').insert({
      username: ownerUsername,
      display_name: ownerUsername,
      password_hash: passwordHash,
      role: 'owner',
      status: 'active',
      allowed_products: [],
      created_by: 'seed',
    });
    if (error) throw error;
    console.log(`Created owner account: ${ownerUsername}`);
  }

  // 3. Seed default product if empty
  const { data: existingProducts } = await supabase
    .from('products')
    .select('id')
    .eq('panel_id', defaultPanel.id);

  if (!existingProducts || existingProducts.length === 0) {
    await supabase.from('products').insert({
      panel_id: defaultPanel.id,
      name: 'JERRYMODX_VIP',
    });
  }

  console.log('Seed completed successfully.');
}

seed().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
