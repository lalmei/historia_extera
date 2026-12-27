using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Events;

namespace HistoryEngine.World;

/// <summary>
/// Where a learned craft is held, how it travels, and how it is lost (#251, #256).
/// </summary>
/// <remarks>
/// <para><b>A learned craft has two gates.</b> The ground and the market are
/// <see cref="Crafts.GroundAllows"/>, the same question every craft asks. The knowing is held here,
/// by settlements. <see cref="Crafts.Supports"/> asks both, so a town that could keep a goldsmith but
/// holds no goldsmithing raises none, levies none and names none on its work.</para>
///
/// <para><b>It starts at a few founding seats.</b> Some of the first realms' capitals hold it from
/// the founding. Two capitals that both hold it are two roots with nothing between them, which is
/// what independent origin means (#210) and needs no rule to detect. The shipwright and the
/// bookbinder have a second kind of root: a city on sheltered water with timber in reach may come
/// to the yard's craft on its own, at any time, because a great harbour's boatwrights are where
/// seagoing hulls were worked out (see <see cref="ShipArisingChance"/>); and a town beside a
/// monastery may come to binding in its scriptorium (see <see cref="BookArisingChance"/>).</para>
///
/// <para><b>It travels with a person.</b> A goldsmith free of their indenture — a journeyman or a
/// master — who comes to live in a town the craft could work in brings it with them. That rides on
/// every path a recorded person already moves by: a wandering journeyman (#250), a marriage, a
/// posting, a household following its head. The arrival names the carrier.</para>
///
/// <para><b>And along the roads its trade runs.</b> Most of a town's goldsmiths are in its
/// population, not the record, and their journeymen went looking for shops of their own where the
/// town already traded. That arrival names the town it came from and no person, because nobody in
/// the record made the journey. Either way it is dated and written to the chronicle.</para>
///
/// <para><b>It is lost the way a town's other contents are</b>: when the town is abandoned, when a
/// sack takes enough of it that the workshops do not reopen, or when it spends a generation without
/// the wealth to keep a workshop or bind an apprentice. Each loss is dated and recorded with its
/// cause, and the holding stays on the settlement, so a town that lost the craft is never mistaken
/// for one that did not have it.</para>
///
/// <para><b>A recorded goldsmith is evidence, not the company.</b> The figures in a world are a
/// thin sample of its people (see <see cref="Levies"/>), so a town is not said to lose the craft
/// because its last <em>recorded</em> master died: the workshops are in the population number.
/// The same holds on the way in: a company's journeyman who followed a route is not raised into the
/// record to be named, which would make the craft's spread a second birth rate (see
/// <see cref="Levies"/>, whose ceiling it would break).</para>
/// </remarks>
public static class Practices
{
    /// <summary>Share of founding capitals that hold goldsmithing from the start.</summary>
    /// <remarks>
    /// Half, so most worlds begin with the craft in some realms and not others, and its spread is a
    /// history rather than a given. Measured on the five-seed panel; see the decision log for #256.
    /// </remarks>
    public const double FoundingShare = 0.5;

    /// <summary>A sack taking at least this share of a town ends its learned crafts.</summary>
    /// <remarks>
    /// A sack takes a fifth to nearly half of a town (see <c>Warfare</c>). The worse half of that
    /// range is where the masters are among the dead and the shops among the ashes; a lighter sack
    /// is a town that lost its goods and kept its hands.
    /// </remarks>
    public const double SackShare = 1.0 / 3.0;

    /// <summary>Years without the wealth to keep a workshop before the craft is gone.</summary>
    /// <remarks>
    /// A generation: long enough that no master bound an apprentice in it, and short enough that a
    /// town which lost its routes for good loses the craft within a lifetime.
    /// </remarks>
    public const int DeclineYears = 30;

    /// <summary>Share of founding capitals that hold glassmaking from the start (#266).</summary>
    /// <remarks>
    /// Half the goldsmith's, and asked only of a capital whose own ground has sand and fuel. Glass
    /// is the craft that should be held by few towns at any one time, and the roots are where that
    /// starts; measured on the five-seed panel, see the decision log for #266.
    /// </remarks>
    public const double GlassFoundingShare = 0.25;

    /// <summary>
    /// Chance a year, per trade route, that a town's glassblowers send one of their own down it.
    /// </summary>
    /// <remarks>
    /// A tenth of the goldsmith's <see cref="SpreadChance"/>. Glasshouses kept their recipes
    /// closer than any other trade — the best known of them forbade its masters to leave on pain
    /// of the law — and a glassblower who went abroad was the exception the craft's whole history
    /// turns on, not one journeyman in fifty a year. At a quarter of the goldsmith's the craft was
    /// still climbing at the end of a thousand years and held a quarter of the towns of two seeds;
    /// see the decision log for #266.
    /// </remarks>
    public const double GlassSpreadChance = 0.002;

    /// <summary>Share of founding capitals that hold shipbuilding from the start (#259).</summary>
    /// <remarks>
    /// Asked only of a capital on sheltered water with its own woods, which is already a narrow
    /// ground: most realms are founded inland, and the yard is where a seafaring realm starts.
    /// Measured on the five-seed panel; see the decision log for #259.
    /// </remarks>
    public const double ShipFoundingShare = 0.5;

    /// <summary>
    /// Chance a year, per trade route, that a town's shipwrights send one of their own down it.
    /// </summary>
    /// <remarks>
    /// Between the goldsmith's and the glassblower's. A yard's knowledge was held close, but it
    /// travelled on the very hulls it built: every port a ship called at had seen how it was made,
    /// and a shipwright's journeyman went where the ships already went. The other end must itself
    /// be a harbour with timber in reach, so in practice this is a port-to-port spread. See the
    /// decision log for #259.
    /// </remarks>
    public const double ShipSpreadChance = 0.01;

    /// <summary>
    /// Chance a year that a city on sheltered water with timber in reach, holding no shipwrights,
    /// comes to the craft on its own.
    /// </summary>
    /// <remarks>
    /// <para>Founding capitals are a narrow door: a world whose first seats all stood inland or on
    /// an open shore never built a hull, however many harbour cities it grew later (seeds 2 and 7
    /// of the panel, over a thousand years). A city is the size at which a waterfront keeps enough
    /// boatwrights, timber merchants and owners of cargo that somebody pays for a keel, so the
    /// craft may begin there too.</para>
    ///
    /// <para>Rare on purpose, so the knowing still mostly travels: a city with a trade route to a
    /// yard is far likelier to be reached by its journeymen first. Measured on the five-seed
    /// panel; see the decision log for #259.</para>
    /// </remarks>
    public const double ShipArisingChance = 0.002;

    /// <summary>Share of founding capitals that hold the apothecary's trade from the start (#274).</summary>
    /// <remarks>
    /// <para>Half, the goldsmith's. Remedies were everywhere — every household and every village had
    /// somebody who knew a herb — but a shop that compounded simples and carried spices to a
    /// written receipt was a thing of the great towns, and that shop is the craft. It is as old in
    /// them as the goldsmith's: the first realms' seats are where a world's first ones stand.</para>
    ///
    /// <para>Measured: at a quarter, two seeds of the five-seed panel held no apothecary at the end
    /// of three hundred years — seed 11 rooted nowhere, and seed 2's single root was lost to a
    /// generation without the custom — and a world with no apothecary anywhere is not the claim
    /// the craft makes. See the decision log for #274.</para>
    /// </remarks>
    public const double PhysickFoundingShare = 0.5;

    /// <summary>
    /// Chance a year, per trade route, that a town's apothecaries send one of their own down it.
    /// </summary>
    /// <remarks>
    /// <para>Half the goldsmith's, and five times the glassblower's. Nobody guarded a receipt the
    /// way a glasshouse guarded its furnace: the knowing was written down and copied, and it went
    /// along the same roads as the spices it was made from. What held it back was the custom a shop
    /// needed, which the gate already asks of the town at the other end. Measured on the panel; see
    /// the decision log for #274.</para>
    /// </remarks>
    public const double PhysickSpreadChance = 0.01;

    /// <summary>Share of founding capitals that hold fine dyeing from the start (#262).</summary>
    /// <remarks>
    /// Asked only of a capital with running water and a fleece of its own; the dyestuff comes later,
    /// by the first road to growing country. Measured on the five-seed panel; see the decision log
    /// for #262.
    /// </remarks>
    public const double DyeFoundingShare = 0.35;

    /// <summary>
    /// Chance a year, per trade route, that a town's dyers send one of their own down it.
    /// </summary>
    /// <remarks>
    /// A fifth of the goldsmith's and twice the glassblower's. A dyers' company kept its recipes
    /// as closely as any — the books of them that survive were printed to be sold precisely
    /// because they were not otherwise to be had — but its journeymen followed the cloth, and the
    /// cloth went everywhere. The other end must itself have the water, the looms and a road to the
    /// dyestuff. At half the goldsmith's the craft held 30 of the 39 towns that could keep it, and
    /// 28 of 48, by the three-hundredth year of the two denser seeds, which is a commonplace and
    /// not a famous colour; see the decision log for #262.
    /// </remarks>
    public const double DyeSpreadChance = 0.004;

    /// <summary>Share of founding capitals that hold bookbinding from the start (#273).</summary>
    /// <remarks>
    /// <para>All of them that could: a capital whose own hides and water would keep a tanner, since
    /// parchment is a tanner's. A realm's seat is where its first books are written, and its
    /// scribes came with somebody to sew them; what is learned is every town after the seat. A
    /// seat that holds it binds nothing until a temple, a monastery or a book of its own gives the
    /// binder a house to work for.</para>
    ///
    /// <para>At the goldsmith's half, seed 42 of the panel drew no root on any of its three seats
    /// with a tanner's ground and copied no book in three hundred years, where it had copied
    /// sixty-seven. Measured on the five-seed panel; see the decision log for #273.</para>
    /// </remarks>
    public const double BookFoundingShare = 1.0;

    /// <summary>
    /// Chance a year, per trade route, that a town's binders send one of their own down it (#273).
    /// </summary>
    /// <remarks>
    /// The goldsmith's rate. A binder's practice was a house's rather than a guild's secret, and
    /// it travelled with the houses: a new foundation sent for somebody who could bind before it
    /// sent for books. The other end must have hides, a tanner, and a temple or a library, so in
    /// practice this is a spread between the realm's religious and learned towns.
    /// </remarks>
    public const double BookSpreadChance = 0.02;

    /// <summary>
    /// Chance a year that a town with a scriptorium and the binder's ground, holding no binders,
    /// comes to the craft in its own monastery (#273).
    /// </summary>
    /// <remarks>
    /// <para>The codex was bound first by the houses that wrote in it: sewing on cords and lacing
    /// into boards was worked out in monasteries, by monks, for their own books. A founding seat
    /// is a narrow door for a craft that began in a cloister, and a realm whose seat stands on dry
    /// ground would otherwise wait for a road to bring it.</para>
    ///
    /// <para>Asked only of a town with a monastery at or beside it
    /// (<see cref="Tomes.HasScriptorium"/>), after spread and carry, so a house reached by a road
    /// that year is not also said to have found it. Measured on the panel; see the decision log for
    /// #273.</para>
    /// </remarks>
    public const double BookArisingChance = 0.01;

    /// <summary>The learned crafts, in a fixed order so a capital's rolls are reproducible.</summary>
    private static readonly Craft[] Learned =
    {
        Craft.Goldsmith, Craft.Glassblower, Craft.Shipwright, Craft.Dyer, Craft.Apothecary, Craft.Bookbinder,
    };

    /// <summary>
    /// Whether a founding capital holds each learned craft from the start, and if so records it.
    /// </summary>
    /// <remarks>
    /// Each craft on its own fork, keyed on the town, so a roll shifts no other stream in
    /// worldgen and adding a craft shifts none of the others' roots. The goldsmith's fork is the
    /// one it had when it was the only learned craft.
    /// </remarks>
    public static void Root(WorldState world, Settlement capital, int year)
    {
        foreach (Craft craft in Learned)
        {
            IRng rng = world.Root.Fork("practice.root", capital.Id.ToDiscriminator());
            if (craft != Craft.Goldsmith) rng = rng.Fork("craft", (long)craft);

            if (!Crafts.MaterialAt(world, capital, craft)) continue;
            if (!rng.Chance(FoundingShareOf(craft))) continue;

            Arrive(world, capital, craft, year, PracticeOrigin.Founding, null, EntityId.None);
        }
    }

    // Mature medicinal plant knowledge and storage are the precursor of the
    // apothecary practice. Holding knowledge still requires a market to employ it.
    internal static void Inherit(WorldState world, Settlement town)
    {
        if (town.Inherited is { Herbalism: >= .8, Preservation: >= .28 })
            Arrive(world, town, Craft.Apothecary, 0, PracticeOrigin.Founding, null, EntityId.None);
    }

    private static double FoundingShareOf(Craft craft) => craft switch
    {
        Craft.Glassblower => GlassFoundingShare,
        Craft.Shipwright => ShipFoundingShare,
        Craft.Dyer => DyeFoundingShare,
        Craft.Apothecary => PhysickFoundingShare,
        Craft.Bookbinder => BookFoundingShare,
        _ => FoundingShare,
    };

    private static double SpreadChanceOf(Craft craft) => craft switch
    {
        Craft.Glassblower => GlassSpreadChance,
        Craft.Shipwright => ShipSpreadChance,
        Craft.Dyer => DyeSpreadChance,
        Craft.Apothecary => PhysickSpreadChance,
        Craft.Bookbinder => BookSpreadChance,
        _ => SpreadChance,
    };

    /// <summary>
    /// Chance a year, for each trade route out of a town that keeps a company of a learned craft,
    /// that one of them goes to set up in the town at the other end.
    /// </summary>
    /// <remarks>
    /// The recorded goldsmiths of a world are a handful, and a craft that could only travel with
    /// one of them did not travel: on the five-seed panel it reached eleven towns in a thousand
    /// years and died out entirely in one seed. The company a town keeps is in its population
    /// (<see cref="Crafts.Practitioners"/>). Measured on the panel; see the decision log for #256.
    /// </remarks>
    public const double SpreadChance = 0.02;

    /// <summary>The year's losses, the company's journeymen setting out, and the arrivals they make.</summary>
    public static void Update(WorldState world, int year)
    {
        Decline(world, year);
        Spread(world, year);
        Carry(world, year);
        Arise(world, year);
    }

    /// <summary>Ends a sacked town's learned crafts, when the sack was heavy enough.</summary>
    public static void Sacked(WorldState world, Settlement town, double share, int year)
    {
        if (share < SackShare) return;

        foreach (PracticeHolding holding in town.Practices)
        {
            if (holding.IsHeld) Lose(world, town, holding, PracticeLoss.Sacked, year);
        }
    }

    /// <summary>Whether any of the realm's living towns can make this learned craft's work now.</summary>
    public static bool RealmCanMake(WorldState world, Civilization civilization, Craft craft)
    {
        foreach (Settlement settlement in world.ActiveSettlementsOf(civilization))
        {
            if (Crafts.Supports(world, settlement, craft)) return true;
        }

        return false;
    }

    private static void Decline(WorldState world, int year)
    {
        foreach (Settlement settlement in world.Settlements)
        {
            if (settlement.Practices.Count == 0) continue;

            bool? market = null;

            foreach (PracticeHolding holding in settlement.Practices)
            {
                if (!holding.IsHeld) continue;

                if (!settlement.IsActive)
                {
                    Lose(world, settlement, holding, PracticeLoss.Abandoned, year);
                    continue;
                }

                market ??= Crafts.HasMarket(world, settlement);
                if (market.Value)
                {
                    holding.YearsWithoutMarket = 0;
                    continue;
                }

                holding.YearsWithoutMarket++;
                if (holding.YearsWithoutMarket >= DeclineYears)
                {
                    Lose(world, settlement, holding, PracticeLoss.Decline, year);
                }
            }
        }
    }

    /// <summary>
    /// A town that keeps a company of a learned craft sends one of them along a trade route to a
    /// town that could keep a workshop and has nobody who knows how.
    /// </summary>
    /// <remarks>
    /// <para>Nobody is raised: the journeyman is one of the company the town's population already
    /// holds, so the arrival names where the craft came from and no carrier. A holding that arrived
    /// this year does not send anyone on in the same year, so the craft moves one road a year and
    /// not as far as the iteration order happens to reach.</para>
    ///
    /// <para>Forked on the sending town and the year, so whether one town's goldsmiths travel does
    /// not depend on how many other towns were asked first. At most one a year from each town.</para>
    /// </remarks>
    private static void Spread(WorldState world, int year)
    {
        foreach (Settlement home in world.Settlements)
        {
            if (!home.IsActive || home.Practices.Count == 0) continue;

            foreach (PracticeHolding holding in home.Practices)
            {
                if (!holding.IsHeld || holding.Since >= year) continue;
                if (!Crafts.Supports(world, home, holding.Craft)) continue;

                IRng rng = world.Root
                    .Fork("practice.spread", home.Id.ToDiscriminator())
                    .Fork("year", year)
                    .Fork("craft", (long)holding.Craft);

                foreach (TradeRoute route in TradeRoutes.From(world, home.Id))
                {
                    EntityId otherId = route.Other(home.Id);
                    if (otherId.IsNone || otherId == home.Id || !world.Settlements.Contains(otherId)) continue;

                    Settlement other = world.Settlements[otherId];
                    if (!other.IsActive || other.Holds(holding.Craft)) continue;
                    if (!Crafts.GroundAllows(world, other, holding.Craft)) continue;
                    if (!rng.Chance(SpreadChanceOf(holding.Craft))) continue;

                    Arrive(world, other, holding.Craft, year, PracticeOrigin.Followed, null, home.Id);
                    break;
                }
            }
        }
    }

    /// <summary>A craftsman who knows a learned craft, living where it is not yet held, brings it.</summary>
    /// <remarks>
    /// Figures in id order, so when two carriers reach the same town in one year the earlier-born
    /// is named, with nothing rolled.
    /// </remarks>
    private static void Carry(WorldState world, int year)
    {
        foreach (Figure figure in world.LivingFigures)
        {
            if (!Crafts.IsLearned(figure.Craft)) continue;

            // An apprentice is still learning it, and cannot teach what they do not yet have.
            if (figure.Grade < CraftGrade.Journeyman) continue;

            EntityId home = figure.ResidenceSettlementId;
            if (home.IsNone || !world.Settlements.Contains(home)) continue;

            Settlement town = world.Settlements[home];
            if (!town.IsActive || town.Holds(figure.Craft)) continue;
            if (!Crafts.GroundAllows(world, town, figure.Craft)) continue;

            Arrive(world, town, figure.Craft, year, PracticeOrigin.Carried, figure, CameFrom(figure, home));
        }
    }

    /// <summary>A harbour city that holds no shipwrights comes to the craft on its own, rarely.</summary>
    /// <remarks>
    /// After the arrivals by road and by person, so a city reached by the craft this year is not
    /// also said to have found it. Forked on the city and the year, so whether one city's
    /// boatwrights get there does not depend on how many others were asked first.
    /// </remarks>
    private static void Arise(WorldState world, int year)
    {
        foreach (Settlement city in world.Settlements)
        {
            if (!city.IsActive || city.Tier < SettlementTier.City) continue;
            if (city.Holds(Craft.Shipwright)) continue;
            if (!Crafts.GroundAllows(world, city, Craft.Shipwright)) continue;

            IRng rng = world.Root
                .Fork("practice.arise", city.Id.ToDiscriminator())
                .Fork("year", year);
            // Canoe building speeds later invention where timber and shelter permit it.
            double chance = ShipArisingChance * (1 + (city.Inherited?.Watercraft ?? 0));
            if (!rng.Chance(chance)) continue;

            Arrive(world, city, Craft.Shipwright, year, PracticeOrigin.Arose, null, EntityId.None);
        }

        AriseInScriptoria(world, year);
    }

    /// <summary>A town with a scriptorium that holds no binders comes to the craft on its own, rarely.</summary>
    /// <remarks>
    /// The shipwright's rule with a monastery where the harbour city was. Forked on the town, the
    /// year and the craft, so the shipwright's rolls do not move.
    /// </remarks>
    private static void AriseInScriptoria(WorldState world, int year)
    {
        foreach (Settlement town in world.Settlements)
        {
            if (!town.IsActive || town.Tier < SettlementTier.Town) continue;
            if (town.Holds(Craft.Bookbinder)) continue;
            if (!Tomes.HasScriptorium(world, town)) continue;
            if (!Crafts.GroundAllows(world, town, Craft.Bookbinder)) continue;

            IRng rng = world.Root
                .Fork("practice.arise", town.Id.ToDiscriminator())
                .Fork("year", year)
                .Fork("craft", (long)Craft.Bookbinder);
            if (!rng.Chance(BookArisingChance)) continue;

            Arrive(world, town, Craft.Bookbinder, year, PracticeOrigin.Arose, null, EntityId.None);
        }
    }

    /// <summary>The last place the carrier lived before this one, where the record knows.</summary>
    private static EntityId CameFrom(Figure figure, EntityId home)
    {
        for (int i = figure.Residences.Count - 1; i >= 0; i--)
        {
            EntityId was = figure.Residences[i].SettlementId;
            if (!was.IsNone && was != home) return was;
        }

        return EntityId.None;
    }

    private static void Arrive(
        WorldState world,
        Settlement town,
        Craft craft,
        int year,
        PracticeOrigin origin,
        Figure? carrier,
        EntityId from)
    {
        // Asked before the holding is added, so the town is not counted as its own predecessor.
        bool firstInRealm = !HeldElsewhereInRealm(world, town, craft);

        town.Practices.Add(new PracticeHolding(craft, year, origin, carrier?.Id ?? EntityId.None, from));

        var data = new DetMap<string, string> { ["craft"] = Crafts.Label(craft) };
        if (origin == PracticeOrigin.Founding) data["since"] = "at its founding";
        if (origin == PracticeOrigin.Arose)
        {
            data["since"] = craft == Craft.Bookbinder ? "in its own scriptorium" : "among its own boatwrights";
        }
        if (origin == PracticeOrigin.Neighbours) data["since"] = "by way of those who live outside the realms";
        if (!from.IsNone && world.Settlements.Contains(from)) data["from"] = world.Settlements[from].Name;

        world.Chronicle.Record(
            year,
            EventKind.PracticeArrived,
            town.Id,
            obj: carrier?.Id ?? EntityId.None,
            location: town.RegionId,
            extra: RealmMark(world, town, firstInRealm),
            data: data);
    }

    /// <summary>A craft that a group outside the realms learned in one town and shows in another, if it could work there.</summary>
    internal static void Bring(WorldState world, Settlement town, Craft craft, int year, EntityId from)
    {
        if (town.Holds(craft) || !Crafts.GroundAllows(world, town, craft)) return;
        Arrive(world, town, craft, year, PracticeOrigin.Neighbours, null, from);
    }

    /// <summary>
    /// Whether another living town of the same realm holds this craft now.
    /// </summary>
    /// <remarks>
    /// <para>What makes a town's arrival or loss the realm's (#266). The craft is held by towns and
    /// never by the realm, so the realm's history of it is read off its towns: the first of them to
    /// hold it is when the craft came to the realm, with that town's cause, and the last to lose it
    /// is when the realm lost it, with that town's. Both events carry the realm in <c>extra</c>, so
    /// they stand on the realm's page as well as the town's.</para>
    ///
    /// <para>A town that changes hands takes its holding into its new realm without an arrival,
    /// because nothing arrived in the town. The realm's first holder is then a conquest the
    /// chronicle already records, not this one.</para>
    /// </remarks>
    private static bool HeldElsewhereInRealm(WorldState world, Settlement town, Craft craft)
    {
        if (town.CivilizationId.IsNone) return false;

        foreach (Settlement other in world.Settlements)
        {
            if (other.Id == town.Id || !other.IsActive) continue;
            if (other.CivilizationId != town.CivilizationId) continue;
            if (other.Holds(craft)) return true;
        }

        return false;
    }

    private static IReadOnlyList<EntityId>? RealmMark(WorldState world, Settlement town, bool marks) =>
        marks && !town.CivilizationId.IsNone && world.Civilizations.Contains(town.CivilizationId)
            ? new[] { town.CivilizationId }
            : null;

    private static void Lose(
        WorldState world, Settlement town, PracticeHolding holding, PracticeLoss loss, int year)
    {
        holding.LostYear = year;
        holding.Loss = loss;

        bool lastInRealm = !HeldElsewhereInRealm(world, town, holding.Craft);

        world.Chronicle.Record(
            year,
            EventKind.PracticeLost,
            town.Id,
            location: town.RegionId,
            extra: RealmMark(world, town, lastInRealm),
            data: Chronicle.Data(
                ("craft", Crafts.Label(holding.Craft)),
                ("cause", Cause(loss)),
                ("since", holding.Since.ToString(System.Globalization.CultureInfo.InvariantCulture))));
    }

    /// <summary>A bare noun phrase: the template says "lost to {cause}".</summary>
    private static string Cause(PracticeLoss loss) => loss switch
    {
        PracticeLoss.Abandoned => "the town's abandonment",
        PracticeLoss.Sacked => "the sack",
        PracticeLoss.Decline => "a generation without the custom to keep a workshop",
        _ => "time",
    };
}
