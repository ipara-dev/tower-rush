// Damage rules shared by towers, soldiers, spells and burning ground.
//   physical: absorbed first by a shield pool (explosions count double against shields), then reduced by armor
//   magic:    reduced by magic resist, ignores shields
//   true:     ignores everything
// Curses (hex) multiply all damage taken; armor shred lowers armor temporarily.
export function computeDamage(enemy, spec, amount, type, {splash = false} = {}) {
  let dmg = amount * (enemy.hexTime > 0 ? enemy.hexMult : 1);
  let shieldHit = 0;
  if (type === 'physical') {
    if (enemy.shield > 0) {
      const factor = splash ? 2 : 1;
      shieldHit = Math.min(enemy.shield, dmg * factor);
      dmg -= shieldHit / factor;
    }
    const armor = Math.max(0, (spec.armor ?? 0) - (enemy.shredTime > 0 ? enemy.shred : 0));
    dmg *= 1 - armor;
  } else if (type === 'magic') dmg *= 1 - (spec.magicResist ?? 0);
  return {damage: Math.max(0, dmg), shieldHit};
}

export function distance(a, b) { return Math.hypot(a.x - b.x, a.y - b.y); }
