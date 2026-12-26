using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.World;

namespace HistoryEngine.Systems;

/// <summary>
/// The making of things worth writing down, and the circulation of written works.
/// </summary>
/// <remarks>
/// <para><b>Objects move with events; books spread with time.</b> Looting, abandonment and loss
/// still belong to the systems that cause them. Copying is different: it is slow ordinary work,
/// so this yearly tick lets an existing exemplar travel through realm, faith and trade networks.
/// A copy remains attached to the original work rather than becoming another famous artifact.</para>
///
/// <para><b>What a place makes is what a place is.</b> A shrine produces relics, a craft town
/// produces work in gold and ink, a mining town produces weapons, and a capital with a king on
/// the throne produces regalia. Specialization has fed capacity since M4 and site choice since
/// M1; this is the first thing that turns it into objects, so a chronicle of a mining city reads
/// differently from one of a holy city in a way a reader notices without being told the rule.</para>
///
/// <para>Runs last in each season, after the houses. Creation and circulation still happen only
/// in the opening season, so a thing made in the reign of a ruler crowned this spring is
/// attributed to them rather than to whoever the year began with. Estate settlement also runs
/// after later seasonal docket entries: a ruler killed by a plague in the final winter must not
/// remain the recorded owner merely because there is no following spring.</para>
///
/// <para>Samples no terrain.</para>
/// </remarks>
public sealed class ArtifactSystem : ISystem
{
    /// <summary>Yearly chance a qualifying settlement makes something, before its character.</summary>
    private const double CreationChance = 0.0022;

    /// <summary>
    /// Baseline appetite, lowered from 0.6 by half of <see cref="ScholarlyAppetite"/>.
    /// </summary>
    /// <remarks>
    /// Keeps the mean across a world's realms where it was before Learning existed, so the dial
    /// changes who commissions and not how much gets commissioned.
    /// </remarks>
    private const double ScholarlyFloor = 0.475;

    /// <summary>Extra appetite for commissioning anything at all, at full Learning.</summary>
    /// <remarks>
    /// Deliberately the smaller half of what Learning does. A scholarly court is not chiefly a
    /// court that makes <em>more</em> things — it is one that makes different ones, which is
    /// <see cref="Choose"/>'s business. Turning the dial into a volume knob would give a learned
    /// realm more weapons and relics too, which is not what the dial means.
    /// </remarks>
    private const double ScholarlyAppetite = 0.25;

    /// <summary>Odds a town with no particular craft produces a book anyway, at full Learning.</summary>
    private const double ScholarlyBias = 0.5;

    public string Name => "artifacts";

    public Cadence Cadence => Cadence.Seasonal;

    public void Tick(WorldState world, Stamp now)
    {
        int year = now.Year;

        // Annual creation and circulation stay on the opening step. Later seasonal ticks exist
        // solely to settle deaths resolved from the docket after that step.
        if (now.Day != 0)
        {
            Treasures.SettleEstates(world, year);
            return;
        }

        IRng rng = world.Root.Fork(Name, year);

        // Before anything is rolled for, so what is still on somebody's bench or desk holds its
        // place in the town's limits.
        OpenWorks open = Commissions.Advance(world, year);

        // Built once for the whole world rather than per settlement: creation is rare and the
        // figure list is not, so scanning it inside the settlement loop would cost a full pass
        // over every person alive for each of a handful of objects a century.
        // A lookup table, never enumerated. The guard bans this type in a system because
        // `foreach` over one drifts with insertion history; this map is only ever read by key,
        // through Makers.Find, so no ordering of it reaches the simulation. DetMap would be the
        // wrong instrument as well as an unnecessary one: a sorted array with O(n) insertion,
        // documented for the small per-civilization maps, where this holds every craftsman
        // alive — thousands by a thousand years — and is rebuilt every year.
        Dictionary<(EntityId Town, Craft Trade), Figure> guildsmen // det:ok
            = Makers.Guildsmen(world, year);

        // Before anything is written or copied: who can read this year decides both.
        Literacy.Advance(world, year);

        foreach (Civilization civilization in world.ActiveCivilizations())
        {
            // Patronage is a decision of the court, so this is the realm's effective values: a
            // learned ruler commissions books his father would not have paid for, and a realm
            // in the middle of a plague commissions rather less of anything.
            CultureValues values = world.ValuesFor(civilization);

            foreach (Settlement settlement in world.ActiveSettlementsOf(civilization))
            {
                // Below a town there is neither the wealth to commission anything nor a chronicle
                // that would have recorded it.
                if (settlement.Tier < SettlementTier.Town) continue;

                double chance = CreationChance * Appetite(settlement, values);
                if (chance <= 0.0 || !rng.Chance(chance)) continue;

                // A treasury of twenty is a warehouse, not a legend. The cap is what keeps the
                // handful of famous objects in a world actually famous — and it is the wrong
                // question to ask of a book. A library of twenty is a library, so the two are
                // counted apart: sharing one budget meant a town holding a crown, a sword and a
                // relic could never write anything again, for ever.
                (int books, int objects) = open.Promised(world, settlement.Id);
                int shelf = Shelves.Limit(HousesOfLetters.At(world, settlement.Id));
                if (objects >= Treasures.TreasuryLimit && books >= shelf) continue;

                ArtifactKind kind = Choose(world, settlement, civilization, values, year, rng);

                // Asked after the choice rather than before it, because which cap applies is not
                // known until the place has said what it would make.
                if (kind == ArtifactKind.Tome
                    ? books >= shelf
                    : objects >= Treasures.TreasuryLimit)
                {
                    continue;
                }

                // Who paid. Regalia is commissioned by the crown and named for it; everything
                // else a town makes it makes for itself, and the object is named for the place.
                EntityId patron = kind == ArtifactKind.Regalia
                    ? civilization.CurrentRulerId
                    : EntityId.None;

                EntityId owner = LivingPatron(civilization, world);

                // And who made it. The town's own craftsman where the record holds one, and
                // otherwise one raised out of its population — the levy fires here and nowhere
                // else, because this is the only place in the year that asks for a maker by name.
                // Still empty where the place could not have held the trade at all: see Makers
                // and Levies on why anonymity stays the honest answer for those.
                EntityId maker = Levies.ForMaking(world, settlement, kind, year, guildsmen);

                // Regalia is a master's work, always (#256). A crown whose own seat keeps no
                // goldsmith sends for one from wherever in the realm the craft is held; Choose has
                // already refused regalia to a realm where it is held nowhere.
                if (maker.IsNone && kind == ArtifactKind.Regalia)
                {
                    maker = SendFor(world, civilization, settlement, kind, year, guildsmen);
                }

                EntityId faith = kind is ArtifactKind.Relic or ArtifactKind.Idol
                    ? settlement.ReligionId
                    : EntityId.None;

                Treasures.Create(world, settlement, kind, maker, faith, year, owner, patronId: patron);
            }
        }

        Tomes.Commission(world, year, open);

        // Last of the things begun: a work takes years, and what the year has just made comes first
        // for the room a town has left.
        Commissions.Order(world, year, open);
        Commissions.Compose(world, year, open);
        Commissions.Teach(world, year, open);

        // Before the year's copies, which a new house draws. It asks what stood on the shelves when the
        // year's writing was done.
        HousesOfLetters.Tick(world, year);

        // After the houses, so that one opened this year can be given somebody to keep it.
        Letters.Tick(world, year);
        Treasures.SettleEstates(world, year);
        Treasures.ExchangeGifts(world, year);
        Tomes.Distribute(world, year);
        Tomes.Revise(world, year);

        // What the ground gives up comes first, so nobody sets out this year after a thing already found.
        LostThings.Unearth(world, year);

        // After everything that could have given somebody else a goal this year. The first road is
        // next year's.
        Quests.Begin(world, year);

        // Written down here rather than in a system of its own, and the reason is that an
        // observation is a made record like the rest of this pass: it needs the year's offices and
        // households settled to know who keeps the register, and it belongs beside the tomes it
        // will eventually end up inside. A system of its own would also change the order hash for
        // a pass that writes at most a handful of lines a century.
        Skywatch.Record(world, year);
        Skywatch.Answer(world, year);

        // Last, and after the copies: what a realm holds this year is read off the carriers that
        // exist once the year's writing, copying and dying have all happened.
        ClaimTransmission.Trace(world, year);

        // And then what each realm makes of what it now has, which is a different question and
        // is allowed a different answer: a realm can hold a reading it argues with for centuries.
        ClaimStandings.Weigh(world, year);
    }

    /// <summary>
    /// A master of the craft from elsewhere in the realm, for a commission the seat could not fill.
    /// </summary>
    /// <remarks>
    /// A master the record already holds first, in any town of the realm, then one raised out of the
    /// first town that could have kept them — the same find-then-levy order
    /// <see cref="Levies.ForMaking"/> uses at home, so a realm with a named goldsmith never raises a
    /// rival to make its crown. Towns in id order, so nothing rolls.
    /// </remarks>
    private static EntityId SendFor(
        WorldState world,
        Civilization civilization,
        Settlement seat,
        ArtifactKind kind,
        int year,
        Dictionary<(EntityId Town, Craft Trade), Figure> guildsmen) // det:ok — read by key, as above
    {
        foreach (Settlement town in world.ActiveSettlementsOf(civilization))
        {
            if (town.Id == seat.Id) continue;

            EntityId found = Makers.Find(town.Id, kind, guildsmen);
            if (!found.IsNone) return found;
        }

        foreach (Settlement town in world.ActiveSettlementsOf(civilization))
        {
            if (town.Id == seat.Id) continue;

            EntityId raised = Levies.ForMaking(world, town, kind, year, guildsmen);
            if (!raised.IsNone) return raised;
        }

        return EntityId.None;
    }

    private static EntityId LivingPatron(Civilization civilization, WorldState world)
    {
        if (civilization.CurrentRulerId.IsNone || !world.Figures.Contains(civilization.CurrentRulerId))
        {
            return EntityId.None;
        }

        Figure ruler = world.Figures[civilization.CurrentRulerId];
        return ruler.IsAlive ? ruler.Id : EntityId.None;
    }

    /// <summary>How much a settlement's character and its realm's inclinations incline it to make things.</summary>
    private static double Appetite(Settlement settlement, CultureValues values)
    {
        double craft = settlement.Specialization switch
        {
            SettlementSpecialization.Crafts => 2.6,
            SettlementSpecialization.Shrine => 2.2,
            SettlementSpecialization.Mining => 1.5,
            SettlementSpecialization.Trade => 1.3,
            _ => 0.7,
        };

        double size = settlement.Tier == SettlementTier.City ? 1.7 : 1.0;
        double seat = settlement.IsCapital ? 1.5 : 1.0;

        // Tradition makes a people keep and celebrate what it makes; piety pays for the rest; and
        // a learned court commissions work nobody had asked it for.
        //
        // The floor is lowered by half of Learning's mean contribution so that adding the dial
        // redistributes appetite rather than inflating it. A learned realm should make more than
        // an unlearned one, not more than the world used to make in total — the alternative
        // quietly raises every realm's artifact volume by a tenth, which is a calibration change
        // masquerading as a feature.
        double inclination = ScholarlyFloor
            + (values.Tradition * 0.6)
            + (values.Piety * 0.4)
            + (values.Learning * ScholarlyAppetite);

        return craft * size * seat * inclination;
    }

    /// <summary>
    /// What this place would make.
    /// </summary>
    /// <remarks>
    /// Decided by the settlement rather than rolled freely, so the object explains where it came
    /// from. The only randomness is between things a place could plausibly produce.
    /// </remarks>
    private static ArtifactKind Choose(
        WorldState world,
        Settlement settlement,
        Civilization civilization,
        CultureValues values,
        int year,
        IRng rng)
    {
        bool devout = !settlement.ReligionId.IsNone && world.Religions.Contains(settlement.ReligionId);

        if (settlement.Specialization == SettlementSpecialization.Shrine && devout)
        {
            return rng.Chance(0.6) ? ArtifactKind.Relic : ArtifactKind.Idol;
        }

        // Regalia needs a crown to belong to, a living head to put it on, and a goldsmith somewhere
        // in the realm who knows how to make it (#256). A crown whose towns have never worked gold
        // does not commission a crown; it commissions something its people can make.
        if (settlement.IsCapital
            && !civilization.CurrentRulerId.IsNone
            && world.Figures.Contains(civilization.CurrentRulerId)
            && world.Figures[civilization.CurrentRulerId].IsAlive
            && Practices.RealmCanMake(world, civilization, Craft.Goldsmith)
            && rng.Chance(0.45))
        {
            return ArtifactKind.Regalia;
        }

        // Where a place could make either a fine object or a book, how learned its realm is
        // decides which. This is the larger half of what Learning does: a scholarly court is
        // known for what it wrote, not for how much it commissioned.
        double jewelOverTome = DetMath.Lerp(0.65, 0.30, values.Learning);

        // A blade is iron work, and iron work needs a forge the place could hold (#254). A town
        // with neither ore nor fuel by ground or road makes something else rather than a weapon
        // nobody in it could have made — the armourer asks for the same metal, so the smith's gate
        // is the whole question.
        bool forge = Crafts.Supports(world, settlement, Craft.Smith);

        // And a jewel is gold work, which needs a goldsmith the place could hold — the wealth to keep
        // one and the knowing to be one (#256). Where either is missing the share goes to what the
        // town can make, rather than to a jewel with nobody to have set it.
        bool goldwork = Crafts.Supports(world, settlement, Craft.Goldsmith);
        ArtifactKind[] ordinary = Ordinary(forge, goldwork);

        // Harness is the armourer's alone (#255), and the armourer's gate is the smith's metal in a
        // town big enough to keep a second guild. Where that holds, part of what would have been a
        // blade is a harness instead — split out of the iron work rather than added beside it, so
        // armour takes from the forge's share and never from the goldsmith's.
        double armour = Crafts.Supports(world, settlement, Craft.Armourer)
            ? ArmourShare(world, civilization, values, year)
            : 0.0;

        // A garment is the weaver's work, and the weaver stands on wool or flax the town can reach
        // (#261). Asked only of the craft town, which is a cloth town before it is anything else
        // (see Specializations.RequiredCrafts). Not of the herding town that grows the fleece: no
        // pastoral settlement on the five-seed panel reaches a town's size in a thousand years, and
        // nothing below a town commissions anything, so its wool reaches the record by road, in the
        // craft town's supply. Not of an ordinary town either, where a loom is somebody's second
        // job and makes nothing a treasury would list.
        bool loom = Crafts.Supports(world, settlement, Craft.Weaver);

        ArtifactKind kind = settlement.Specialization switch
        {
            SettlementSpecialization.Mining => forge && rng.Chance(0.55) ? ArtifactKind.Weapon
                : goldwork ? ArtifactKind.Jewel
                : forge ? ArtifactKind.Weapon
                : ArtifactKind.Tome,
            // The jewel's draw is unchanged, so a craft town makes exactly the gold work it did;
            // the garment comes out of what was the book's share, on the same dial — a fine object
            // or a written one, and a learned realm leans to the second.
            SettlementSpecialization.Crafts => rng.Chance(jewelOverTome) && goldwork ? ArtifactKind.Jewel
                : loom && rng.Chance(jewelOverTome) ? ArtifactKind.Clothing
                : ArtifactKind.Tome,
            SettlementSpecialization.Trade => rng.Chance(jewelOverTome) && goldwork ? ArtifactKind.Jewel : ArtifactKind.Tome,
            _ when devout && rng.Chance(0.35) => ArtifactKind.Relic,

            // A learned realm writes things down even where there is no craft to speak of.
            _ when rng.Chance(values.Learning * ScholarlyBias) => ArtifactKind.Tome,

            // Everywhere else spreads across the three things any town can produce. Falling
            // through to a single kind made half the objects in the world books, because most
            // settlements farm and farming has no craft of its own.
            _ => ordinary[rng.NextInt(ordinary.Length)],
        };

        // Drawn only for iron work in an armourer's town, so every other place keeps the stream it
        // had and the change stays confined to the decisions it is about.
        return kind == ArtifactKind.Weapon && armour > 0.0 && rng.Chance(armour)
            ? ArtifactKind.Armor
            : kind;
    }

    /// <summary>How long after a war a realm is still a customer for harness.</summary>
    private const int ArmourMemoryYears = 20;

    /// <summary>
    /// Of the iron work an armourer's town makes, the share that is armour.
    /// </summary>
    /// <remarks>
    /// <para><b>Armour has a customer, and the customer is a realm that fights.</b> A sword is
    /// kept by anyone who can afford one; a harness is ordered by a lord who expects to need it.
    /// So the share follows the realm's aggression, and rises again for a realm that has been at
    /// war within <see cref="ArmourMemoryYears"/> years — the order book an armourer kept was the
    /// last campaign's losses.</para>
    ///
    /// <para><b>Held under a half.</b> A peaceable realm still orders a little, and the most
    /// warlike realm fresh from a war orders harness for a little over half of its iron work —
    /// so across a world the blade stays the commoner thing, which is what the treasury cap would
    /// otherwise let armour take from it.</para>
    /// </remarks>
    private static double ArmourShare(
        WorldState world, Civilization civilization, CultureValues values, int year)
    {
        double share = DetMath.Lerp(0.12, 0.40, values.Aggression);
        return FoughtLately(world, civilization.Id, year) ? share + 0.15 : share;
    }

    /// <summary>Whether a realm is at war, or was within <see cref="ArmourMemoryYears"/>.</summary>
    private static bool FoughtLately(WorldState world, EntityId civilizationId, int year)
    {
        foreach (War war in world.Wars)
        {
            if (war.EndYear is int ended && year - ended > ArmourMemoryYears) continue;
            if (war.Attackers.Contains(civilizationId) || war.Defenders.Contains(civilizationId))
            {
                return true;
            }
        }

        return false;
    }

    /// <summary>
    /// What a town with no particular character makes, out of the workshops it could keep. Fixed
    /// order, for reproducibility; anyone can write, so a book is always among them.
    /// </summary>
    private static ArtifactKind[] Ordinary(bool forge, bool goldwork) => (forge, goldwork) switch
    {
        (true, true) => Everything,
        (true, false) => Forged,
        (false, true) => Gilded,
        _ => Written,
    };

    private static readonly ArtifactKind[] Everything = { ArtifactKind.Tome, ArtifactKind.Jewel, ArtifactKind.Weapon };
    private static readonly ArtifactKind[] Forged = { ArtifactKind.Tome, ArtifactKind.Weapon };
    private static readonly ArtifactKind[] Gilded = { ArtifactKind.Tome, ArtifactKind.Jewel };
    private static readonly ArtifactKind[] Written = { ArtifactKind.Tome };
}
