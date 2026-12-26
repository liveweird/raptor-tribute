# Content Reference — weapons, drafts, power-ups

Generated from the parsed registries (`src/content/data/*.ts` via `src/content/registry.ts`) so the numbers cannot drift from the source. Regenerate by dumping the registries and rebuilding this file; hand-edit only the prose.

## How weapons work

- `kind` picks the firing model and `behavior` adds special rules. Projectile `damage` is per round and `fireRate` is volleys per second. Player beams list damage per second. Their damage lands in fixed ticks and fire-rate bonuses scale damage output. The enemy targeting laser uses damage per tick. `speed` is units per second, `count` and `spread` shape the volley, and `life` is the projectile lifetime or bomb fuse in seconds.

- `hp` sets how many opposing hits shoot down a projectile. `hp: 0` makes the projectile immune to interception. Target shields can still absorb its damage.

- `pierce` lets a round pass through the first target it hits. `shieldPierce` is flat damage that bypasses a target's shield per hit. `homing` is missile turn rate in rad/s; `homingRange` (default 16) is the seeker acquisition range. `burnDps`/`burnDuration` apply damage-over-time on hit.

- Hold **K**, left **Shift**, or the gamepad's left bumper to use alternate fire.
  Each pilot has three seconds of charge. Releasing the control saves the
  remaining charge. Exhausting it starts a five-second recharge while the
  weapons return to standard fire. Mining Laser energy and lockout are separate
  from this charge.

## Weapons — Player arms

| Weapon                         | Kind / behavior    | Damage | Rate | Speed | Count | Spread | Life | HP  | Pierce | ShieldPierce | Homing / range | Burn | Beam energy | Alt fire              | Colour    |
| ------------------------------ | ------------------ | ------ | ---- | ----- | ----- | ------ | ---- | --- | ------ | ------------ | -------------- | ---- | ----------- | --------------------- | --------- |
| **Vulcan Cannon** (`vulcan`)   | bullet / standard  | 6      | 5    | 36    | 1     | 0.02   | 0.8  | 0   | —      | —            | —              | —    | —           | Shredder Burst        | `#7df9ff` |
| **Scatter Shot** (`scatter`)   | bullet / standard  | 4      | 5    | 30    | 5     | 0.55   | 2.5  | 1   | —      | —            | —              | —    | —           | spread 0.9            | `#ffd166` |
| **Piercing Laser** (`lance`)   | laser / standard   | 24     | 2.2  | 62    | 1     | 0      | 1.4  | 0   | yes    | 4            | —              | —    | —           | size ×1.7             | `#ff5d8f` |
| **Swarm Missiles** (`swarm`)   | missile / standard | 16     | 1.5  | 22    | 2     | 0.7    | 3.5  | 0   | —      | —            | 2.8 rad/s / 16 | —    | —           | count ×2, spread 0.15 | `#b3ff66` |
| **Prism Laser** (`ray`)        | beam / standard    | 62     | 10   | —     | 1     | 0      | 2.5  | 0   | —      | 4            | —              | —    | 100/40/25/2 | size ×1.5             | `#ff3b6b` |
| **Hornet Mines** (`mine`)      | bullet / mine      | 48     | 0.9  | 7     | 2     | 0.6    | 6.5  | 3   | —      | —            | —              | —    | —           | rate ×2.4             | `#f6b93b` |
| **Hunter Missiles** (`hunter`) | missile / standard | 34     | 1.2  | 20    | 1     | 0      | 3.4  | 0   | —      | —            | 3.6 rad/s / 16 | —    | —           | rate ×0.85, size ×1.5 | `#ff6b81` |
| **Rocket Salvo** (`rocket`)    | bullet / standard  | 9      | 1.7  | 26    | 6     | 0.85   | 1.3  | 1   | —      | —            | —              | —    | —           | rate ×1.4, count ×2   | `#ffa502` |
| **Wisp Torpedoes** (`torpedo`) | bullet / torpedo   | 42     | 0.85 | 8.5   | 1     | 0      | 1.5  | 1   | —      | —            | —              | —    | —           | rate ×1.8             | `#7d5fff` |
| **Tidal Wave** (`wave`)        | bullet / wave      | 28     | 0.75 | 15    | 1     | 0      | 1.7  | 0   | yes    | —            | —              | —    | —           | size ×1.6             | `#3ad1ff` |

- **Vulcan Cannon** (`vulcan`): Projectile fired up-field. Default `life` 2.5s unless set.
- **Scatter Shot** (`scatter`): Projectile fired up-field. Default `life` 2.5s unless set.
- **Piercing Laser** (`lance`): Fast, narrow laser pulses that penetrate targets and bypass part of their shields.
- **Swarm Missiles** (`swarm`): Guided projectile: turns toward targets at `homing` rad/s within `homingRange` (default 16).
- **Prism Laser** (`ray`): Sustained corridor up-field, ticking `damage` `fireRate`×/s. Drains `energy`; locks out for `cooldown`s when empty, then recharges at `energyRegen`/s.
- **Hornet Mines** (`mine`): Projectile fired up-field. Default `life` 2.5s unless set. Decelerates, hovers, then proximity-detonates. Bomber mines fly forth; Hornet Mines trail behind the ship.
- **Hunter Missiles** (`hunter`): Guided projectile: turns toward targets at `homing` rad/s within `homingRange` (default 16).
- **Rocket Salvo** (`rocket`): Six unguided rockets fan out from the ship, each with a visible exhaust trail.
- **Wisp Torpedoes** (`torpedo`): Heavy slow energy torpedo; shimmers and fades at its 1.5s maximum range.
- **Tidal Wave** (`wave`): Projectile fired up-field. Default `life` 2.5s unless set. Wide piercing wall; hits everything it sweeps over once.

## Weapons — Ship primaries

| Weapon                                   | Kind / behavior    | Damage | Rate | Speed | Count | Spread | Life | HP  | Pierce | ShieldPierce | Homing / range | Burn        | Beam energy  | Alt fire    | Colour    |
| ---------------------------------------- | ------------------ | ------ | ---- | ----- | ----- | ------ | ---- | --- | ------ | ------------ | -------------- | ----------- | ------------ | ----------- | --------- |
| **Mining Laser** (`mining_laser`)        | beam / standard    | 40     | 10   | —     | 1     | 0      | 2.5  | 0   | —      | —            | —              | —           | 90/30/22/1.5 | Wide Cut    | `#ffb020` |
| **Demolisher Mines** (`ship_mine`)       | bullet / mine      | 55     | 0.9  | 14    | 2     | 0.6    | 9    | 3   | —      | —            | —              | —           | —            | Wide Fuse   | `#f6b93b` |
| **Incinerating Rockets** (`incinerator`) | bullet / standard  | 8      | 1.7  | 26    | 1     | 0      | 1.3  | 1   | —      | —            | —              | 14/s × 2.5s | —            | Flashover   | `#ffa502` |
| **Seeker Missiles** (`seeker`)           | missile / standard | 18     | 1.2  | 20    | 2     | 0.5    | 2.6  | 0   | —      | —            | 2.4 rad/s / 10 | —           | —            | Double Rack | `#e879f9` |
| **Cluster Bomb** (`cluster_bomb`)        | missile / bomb     | 40     | 0.5  | 12    | 1     | 0      | 1.2  | 1   | —      | —            | —              | —           | —            | —           | `#ff9f43` |
| **Cluster Bomblet** (`clusterlet`)       | missile / bomb     | 25     | 0.5  | 11    | 1     | 0      | 0.9  | 1   | —      | —            | —              | —           | —            | —           | `#ff7a3d` |

- **Mining Laser** (`mining_laser`): Sustained corridor up-field, ticking `damage` `fireRate`×/s. Drains `energy`; locks out for `cooldown`s when empty, then recharges at `energyRegen`/s.
- **Demolisher Mines** (`ship_mine`): Projectile fired up-field. Default `life` 2.5s unless set. Decelerates, hovers, then proximity-detonates. Bomber mines fly forth; Hornet Mines trail behind the ship.
- **Incinerating Rockets** (`incinerator`): Unguided rockets that set enemies ablaze on impact.
- **Seeker Missiles** (`seeker`): Guided projectile: turns toward targets at `homing` rad/s within `homingRange` (default 16).
- **Cluster Bomb** (`cluster_bomb`): Flies straight and releases five bomblets when its fuse expires or it is shot down.
- **Cluster Bomblet** (`clusterlet`): Fans out from the parent bomb and detonates on its own short fuse or when shot down.

## Primary alternate-fire modes

| Hull        | Mode           | Effect                                                                                                                                                                                                                                 |
| ----------- | -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Allrounder  | Shredder Burst | Vulcan fires 85% more often. Rounds are 12% wider and penetrate one additional target.                                                                                                                                                 |
| Surveyor    | Wide Cut       | The Mining Laser cuts an 80% wider lane and deals 40% more damage per second. It draws 35% more beam energy.                                                                                                                           |
| Demolisher  | Wide Fuse      | Mines launch 50% more often, trigger at 2.30 units, and blast out to 4.50 units. Standard mines trigger at 1.70 and blast out to 3.60 units. Target radius is added for both modes.                                                    |
| Interceptor | Flashover      | Rockets fire 30% more often. A successful impact can spread a short burn to the closest unburned enemy within 2.6 units of impact. The secondary burn deals 60% of the direct burn's damage per second for 1.5 seconds and ends there. |
| Prototype   | Double Rack    | Launches four guided missiles in a wider fan. Each deals 78% of standard missile damage.                                                                                                                                               |

## Weapons — Wild weapons

| Weapon                                 | Kind / behavior    | Damage | Rate | Speed | Count | Spread | Life | HP  | Pierce | ShieldPierce | Homing / range | Burn | Beam energy | Alt fire              | Colour    |
| -------------------------------------- | ------------------ | ------ | ---- | ----- | ----- | ------ | ---- | --- | ------ | ------------ | -------------- | ---- | ----------- | --------------------- | --------- |
| **Railgun** (`railgun`)                | bullet / standard  | 30     | 0.9  | 55    | 1     | 0      | 2    | 0   | yes    | 12           | —              | —    | —           | rate ×1.2, size ×1.35 | `#7efaed` |
| **Flak Burst** (`flak`)                | bullet / flak      | 24     | 1.5  | 24    | 3     | 0.5    | 1.4  | 1   | —      | —            | —              | —    | —           | count ×2, spread 0.25 | `#ffd166` |
| **Boomerang Plasma** (`boomerang`)     | bullet / boomerang | 18     | 1.1  | 22    | 1     | 0      | 2.2  | 0   | yes    | —            | —              | —    | —           | rate ×1.3, count ×2   | `#ff9ff3` |
| **Ricochet Laser** (`ricochet`)        | laser / bounce     | 16     | 1.8  | 40    | 3     | 0.6    | 2    | 0   | —      | —            | —              | —    | —           | spread 0.5            | `#00d2ff` |
| **Orbiting Drones** (`orbiters`)       | bullet / orbit     | 10     | 0.4  | 8     | 3     | 0      | 4    | 0   | —      | —            | —              | —    | —           | count ×2              | `#7efad9` |
| **Drone Missiles** (`companion`)       | missile / standard | 18     | 1    | 21    | 1     | 0      | 3.2  | 0   | —      | —            | 3.2 rad/s / 16 | —    | —           | —                     | `#7efad9` |
| **Timed Rocket Bomb** (`bomb_missile`) | missile / bomb     | 60     | 0.7  | 9     | 1     | 0      | 2.4  | 1   | —      | —            | —              | —    | —           | rate ×1.2, size ×1.15 | `#ff9f43` |

- **Railgun** (`railgun`): Hypervelocity metallic slug; rendered as an opaque kinetic streak that pierces targets and shields.
- **Flak Burst** (`flak`): Projectile fired up-field. Default `life` 2.5s unless set. Shell that airbursts over the first target it closes with, scorching everything in the blast. Enemy flak arms on the player.
- **Boomerang Plasma** (`boomerang`): Projectile fired up-field. Default `life` 2.5s unless set. Hurls up-field, turns at the top and sweeps back through what it passed.
- **Ricochet Laser** (`ricochet`): Thin fast energy bolt; rendered as a streak, hitbox unchanged. Bounces off the field walls instead of dying on them.
- **Orbiting Drones** (`orbiters`): Projectile fired up-field. Default `life` 2.5s unless set. Drones that take up a guarding orbit around the ship and grind whatever touches them.
- **Drone Missiles** (`companion`): Guided projectile: turns toward targets at `homing` rad/s within `homingRange` (default 16).
- **Timed Rocket Bomb** (`bomb_missile`): Slow, straight-flying rocket that explodes when its fuse expires or it is shot down.

## Weapons — Enemy arms

| Weapon                          | Kind / behavior    | Damage | Rate | Speed | Count | Spread | Life | HP  | Pierce | ShieldPierce | Homing / range | Burn | Beam energy | Alt fire | Colour    |
| ------------------------------- | ------------------ | ------ | ---- | ----- | ----- | ------ | ---- | --- | ------ | ------------ | -------------- | ---- | ----------- | -------- | --------- |
| **Flak Shell** (`e_flak`)       | bullet / flak      | 18     | 0.8  | 15    | 1     | 0      | 2.4  | 1   | —      | —            | —              | —    | —           | —        | `#ff9f43` |
| **Ricochet Orb** (`e_bounce`)   | bullet / bounce    | 9      | 0.7  | 19    | 3     | 0.8    | 2.6  | 0   | —      | —            | —              | —    | —           | —        | `#ff6bd8` |
| **Pinwheel Orb** (`e_orb`)      | bullet / standard  | 7      | 0.9  | 13    | 1     | 0      | 3.2  | 0   | —      | —            | —              | —    | —           | —        | `#e879f9` |
| **Shockwave Ring** (`e_shock`)  | bullet / shockwave | 12     | 0.45 | 0.1   | 1     | 0      | 1.6  | 0   | —      | —            | —              | —    | —           | —        | `#ff7a3d` |
| **Targeting Laser** (`e_laser`) | beam / standard    | 6      | 10   | —     | 1     | 0      | 2.5  | 0   | —      | —            | —              | —    | 100/40/25/1 | —        | `#ff3b3b` |
| **Pulse** (`pulse`)             | bullet / standard  | 8      | 1.1  | 16    | 1     | 0      | 2.5  | 0   | —      | —            | —              | —    | —           | —        | `#ff6b6b` |
| **Spit** (`spit`)               | bullet / standard  | 5      | 1.6  | 20    | 1     | 0      | 2.5  | 0   | —      | —            | —              | —    | —           | —        | `#ff9f43` |
| **Fan Spray** (`fan`)           | bullet / standard  | 6      | 0.9  | 15    | 5     | 0.95   | 2.5  | 0   | —      | —            | —              | —    | —           | —        | `#f368e0` |
| **Stinger Missile** (`stinger`) | missile / standard | 10     | 0.8  | 14    | 1     | 0      | 4    | 1   | —      | —            | 1.8 rad/s / 16 | —    | —           | —        | `#ff4d4d` |

- **Flak Shell** (`e_flak`): Projectile fired up-field. Default `life` 2.5s unless set. Shell that airbursts over the first target it closes with, scorching everything in the blast. Enemy flak arms on the player.
- **Ricochet Orb** (`e_bounce`): Projectile fired up-field. Default `life` 2.5s unless set. Bounces off the field walls instead of dying on them.
- **Pinwheel Orb** (`e_orb`): Projectile fired up-field. Default `life` 2.5s unless set.
- **Shockwave Ring** (`e_shock`): Projectile fired up-field. Default `life` 2.5s unless set. Stationary expanding ring; scorches anything standing on the expanding front.
- **Targeting Laser** (`e_laser`): Sustained corridor up-field, ticking `damage` `fireRate`×/s. Drains `energy`; locks out for `cooldown`s when empty, then recharges at `energyRegen`/s.
- **Pulse** (`pulse`): Projectile fired up-field. Default `life` 2.5s unless set.
- **Spit** (`spit`): Projectile fired up-field. Default `life` 2.5s unless set.
- **Fan Spray** (`fan`): Projectile fired up-field. Default `life` 2.5s unless set.
- **Stinger Missile** (`stinger`): Guided projectile: turns toward targets at `homing` rad/s within `homingRange` (default 16).

## Roguelite drafts

Kills feed an XP bar. On level-up, the field freezes and offers up to three
non-maxed drafts that help the living wing's current loadout. Tiers stack
linearly (`per` × level, `per2` × level for the secondary) and last for the
run across missions, retries, and sector loops. `computeStats` applies
them alongside the ship's base stats and shop upgrades.

| Draft                                     | Stat              | Per tier | Secondary | Max tier |
| ----------------------------------------- | ----------------- | -------- | --------- | -------- |
| **Overdrive Emitter** (`overdrive`)       | `fireRate`        | 0.15     | —         | 3        |
| **Range Finder** (`range_finder`)         | `range`           | 0.3      | —         | 3        |
| **Missile Drones** (`drone_pair`)         | `companions`      | 1        | —         | 3        |
| **Reinforced Plating** (`plating`)        | `hull`            | 30       | —         | 3        |
| **Aegis Matrix** (`aegis`)                | `shield`          | 15       | 2.5       | 3        |
| **Piercing Rounds** (`pierce_rounds`)     | `pierce`          | 1        | 3         | 3        |
| **Tractor Magnet** (`tractor_magnet`)     | `magnet`          | 2.5      | —         | 3        |
| **Venom Rounds** (`venom`)                | `poison`          | 0.25     | 10        | 3        |
| **Cryo Rounds** (`cryo`)                  | `freeze`          | 0.12     | —         | 3        |
| **Explosive Rounds** (`explosive_rounds`) | `explosive`       | 16       | —         | 3        |
| **Reactive Armor** (`reactive_armor`)     | `damageReduction` | 0.1      | —         | 3        |

- **Overdrive Emitter** (`overdrive`): +15% fire rate per tier.
- **Range Finder** (`range_finder`): +30% projectile range per tier.
- **Missile Drones** (`drone_pair`): An orbiting drone looses homing missiles per tier.
- **Reinforced Plating** (`plating`): +30 max hull per tier.
- **Aegis Matrix** (`aegis`): +15 regenerating shield per tier, +2.5/s regen.
- **Piercing Rounds** (`pierce_rounds`): Vulcan rounds punch through one extra target per tier; each tier also adds 3 shield piercing.
- **Tractor Magnet** (`tractor_magnet`): +2.5 pickup attraction radius per tier.
- **Venom Rounds** (`venom`): Vulcan hits have a +25% chance per tier to poison: +10 dmg/s.
- **Cryo Rounds** (`cryo`): +12% chance per tier to freeze a target's movement for 1.5s on hit.
- **Explosive Rounds** (`explosive_rounds`): Vulcan kills detonate, hurting nearby enemies.
- **Reactive Armor** (`reactive_armor`): Reduces incoming damage by 10% per tier.

## Shop upgrades

Stat upgrades scale by level (cost = `baseCost × growth^level`); weapon upgrades are one-time unlocks that add a gun to the weapon set.

| Upgrade                              | Kind   | Effect                                                                 | Per level | Base cost | Growth | Max level |
| ------------------------------------ | ------ | ---------------------------------------------------------------------- | --------- | --------- | ------ | --------- |
| **Ablative Armor** (`armor`)         | stat   | +25 hull per level.                                                    | 25        | 150       | 1.7    | 4         |
| **Vector Nozzles** (`engine`)        | stat   | +1.2 speed per level.                                                  | 1.2       | 200       | 1.7    | 4         |
| **Cryo Coolant** (`coolant`)         | stat   | +10% fire rate per level.                                              | 0.1       | 250       | 1.8    | 5         |
| **Depleted Slugs** (`munitions`)     | stat   | +12% damage per level.                                                 | 0.12      | 250       | 1.8    | 5         |
| **Scatter Shot** (`w_scatter`)       | weapon | Unlock the 5-pellet scatter gun.                                       | —         | 400       | 1      | 1         |
| **Piercing Laser** (`w_lance`)       | weapon | Unlock fast laser pulses that pierce every target in their lane.       | —         | 900       | 1      | 1         |
| **Swarm Missiles** (`w_swarm`)       | weapon | Unlock homing missile pods.                                            | —         | 1400      | 1      | 1         |
| **Hornet Mines** (`w_mine`)          | weapon | Unlock proximity mines that hover and blast.                           | —         | 550       | 1      | 1         |
| **Rocket Salvo** (`w_rocket`)        | weapon | Unlock a six-rocket wave per volley.                                   | —         | 650       | 1      | 1         |
| **Hunter Missiles** (`w_hunter`)     | weapon | Unlock heavy single-shot homing missiles.                              | —         | 750       | 1      | 1         |
| **Wisp Torpedoes** (`w_torpedo`)     | weapon | Unlock slow, heavy energy torpedoes that fade at maximum range.        | —         | 850       | 1      | 1         |
| **Tidal Wave** (`w_wave`)            | weapon | Unlock a sweeping wall of piercing energy.                             | —         | 950       | 1      | 1         |
| **Prism Laser** (`w_ray`)            | weapon | Unlock a sustained cutting beam.                                       | —         | 1100      | 1      | 1         |
| **Railgun** (`w_railgun`)            | weapon | Unlock a hypervelocity metallic slug that pierces targets and shields. | —         | 1000      | 1      | 1         |
| **Flak Burst** (`w_flak`)            | weapon | Unlock shells that airburst over their targets.                        | —         | 900       | 1      | 1         |
| **Boomerang Plasma** (`w_boomerang`) | weapon | Unlock plasma that sweeps out and back.                                | —         | 900       | 1      | 1         |
| **Ricochet Laser** (`w_ricochet`)    | weapon | Unlock lasers that rebound off the field walls.                        | —         | 850       | 1      | 1         |
| **Orbiting Drones** (`w_orbiters`)   | weapon | Unlock drones that guard an orbit around your ship.                    | —         | 1200      | 1      | 1         |
| **Timed Rocket Bombs** (`w_bomb`)    | weapon | Unlock slow, straight-flying bombs with timed or shot detonation.      | —         | 800       | 1      | 1         |

## Power-ups

Power-ups fire **immediately on pickup** — there are no carried charges and no power-key activation (the power key is the ship ability). Duration 0 means the effect detonates on pickup.

| Power-up                                        | Duration | Colour    | Mesh                   | Abbrev |
| ----------------------------------------------- | -------- | --------- | ---------------------- | ------ |
| **Aegis Field** (`field`)                       | 5s       | `#48dbfb` | `powerup_field`        | AF     |
| **Concussion Bomb** (`bomb`)                    | 0s       | `#ff4d4d` | `powerup_bomb`         | CB     |
| **Cloaking Suite** (`cloak`)                    | 4s       | `#a29bfe` | `powerup_cloak`        | CS     |
| **Prism Lance** (`ray`)                         | 6s       | `#ff3b6b` | `powerup_ray`          | PL     |
| **Regenerating Energy Shield** (`regen_shield`) | 10s      | `#48dbfb` | `powerup_regen_shield` | RS     |
| **Phase Dash** (`phase`)                        | 1.2s     | `#c8f542` | `powerup_phase`        | PD     |
| **EMP Pulse** (`emp`)                           | 0s       | `#ffd166` | `powerup_emp`          | EMP    |
| **Magnet Field** (`magnet`)                     | 10s      | `#7df9ff` | `powerup_magnet`       | MF     |
| **Repair Nanobots** (`repair`)                  | 0s       | `#3ddc84` | `powerup_repair`       | RN     |
| **Hyper-Core** (`hyper`)                        | 8s       | `#ff9f43` | `powerup_hyper`        | HC     |
| **Bounty Multiplier** (`bounty`)                | 15s      | `#f06bd8` | `powerup_bounty`       | BM     |
| **Scrap-to-Shield Converter** (`scrap_shield`)  | 10s      | `#9fd8ff` | `powerup_scrap_shield` | SS     |

- **Aegis Field** (`field`): Blocks all incoming damage for 5s.
- **Concussion Bomb** (`bomb`): Detonates immediately, damaging enemies and sweeping away hostile fire.
- **Cloaking Suite** (`cloak`): Enemies hold their aimed fire and missiles lose lock for 4s.
- **Prism Lance** (`ray`): A sustained laser corridor for 6s. The pickup powers the beam while the equipped Prism Laser's energy tank recovers.
- **Regenerating Energy Shield** (`regen_shield`): Adds 30 overcharge capacity and regenerates shields at 10/s for 10s.
- **Phase Dash** (`phase`): Grants brief invulnerability to slip through bullet walls.
- **EMP Pulse** (`emp`): Clears enemy fire and adds 25 score per projectile.
- **Magnet Field** (`magnet`): Dramatically widened pickup radius for 10s.
- **Repair Nanobots** (`repair`): Restores 40% hull, or +500 score at full health.
- **Hyper-Core** (`hyper`): Doubles fire rate and movement speed for 8s.
- **Bounty Multiplier** (`bounty`): Doubles team score from enemies and credits you collect for 15s. Ends on hull damage.
- **Scrap-to-Shield Converter** (`scrap_shield`): Collecting currency restores shield energy for 10s.
