using System.Globalization;
using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Events;

namespace HistoryEngine.World;

/// <summary>Books by people who write down how a thing is done (#240).</summary>
/// <remarks>
/// <para><b>Nobody teaches what their own record does not show.</b> A captain who stood at three
/// sieges writes about those three, a master about a craft they have held for ten years, a merchant
/// about the roads they travelled. What the book rests on is kept beside it
/// (<see cref="TomeTeaching"/>), so a reader can go and look.</para>
///
/// <para><b>A practice, not a claim.</b> There is nothing here for the sky to bear out, so a manual
/// carries no <see cref="ClaimRef"/>, and it gives no town a craft: that would change what happens.</para>
///
/// <para><b>One decision in a life.</b> Whether somebody can read, whether they would write and at what
/// age are drawn from their own fork and not from the year's, so asking them again gives the same
/// answer. Few people outside letters could write at all, which is what keeps these books rare.</para>
/// </remarks>
public static class Manuals
{
    /// <summary>The age at which somebody first thinks of leaving a book behind them.</summary>
    private const int FirstAge = 45;

    /// <summary>Not everybody thinks of it at the same age: years after the first, at most.</summary>
    private const int LatestDelay = 10;

    /// <summary>Of those who could write such a book, the share who mean to.</summary>
    private const double WillingShare = 0.60;

    /// <summary>
    /// How much likelier than their town a master is to read. A shop keeps accounts and a company keeps
    /// rolls, and its masters are who keep them.
    /// </summary>
    private const double MasterReads = 2.0;

    /// <summary>And how much less likely an officer is, who has a clerk for it.</summary>
    private const double OfficerReads = 0.7;

    private const int MasteryYears = 10;

    /// <summary>Ventures that came off before a merchant's roads are worth another merchant's time.</summary>
    private const int GoodVentures = 3;

    /// <summary>Entries a book gives. The rest would be a list.</summary>
    private const int Told = 5;

    private const string OnSieges = "a book on sieges";

    private const string OnCraft = "a book on a craft";

    public static bool IsManual(TomeContentKind kind) => kind
        is TomeContentKind.SiegeManual or TomeContentKind.CraftManual or TomeContentKind.RouteBook;

    /// <summary>What such a book is called, before "of" and the name of whoever's knowledge it holds.</summary>
    public static string? Title(TomeContentKind kind) => kind switch
    {
        TomeContentKind.SiegeManual => "Siegecraft",
        TomeContentKind.CraftManual => "Handbook",
        TomeContentKind.RouteBook => "Roadbook",
        _ => null,
    };

    /// <summary>The manual a composition is to become, or null for a book about somebody or something else.</summary>
    internal static TomeContentKind? KindOf(FigureUndertaking work) => work.Objective switch
    {
        OnSieges => TomeContentKind.SiegeManual,
        OnCraft => TomeContentKind.CraftManual,
        _ => null,
    };

    /// <summary>What somebody would write a manual on, and the event that says they can.</summary>
    internal readonly record struct Plan(
        string Objective, MemoryKind Motive, EventKind Source, EntityId Cause);

    /// <summary>Whether this person sits down to write what they know this year, and what about.</summary>
    internal static Plan? PlanFor(WorldState world, Figure figure, Settlement town, int year)
    {
        if (figure.AgeIn(year) < FirstAge) return null;

        IRng life = world.Root.Fork("manual", figure.Id.ToDiscriminator());
        if (!life.Fork("willing").Chance(WillingShare)) return null;
        if (figure.AgeIn(year) < FirstAge + life.Fork("age").NextInt(0, LatestDelay + 1)) return null;

        double trade = figure.Occupation switch
        {
            Occupation.Soldiery => OfficerReads,
            Occupation.Guild => MasterReads,
            _ => 0.0,
        };
        if (!life.Fork("reads").Chance(DetMath.Clamp01((town.Literacy ?? 0.0) * trade))) return null;

        // One try, whatever came of it.
        if (figure.Undertakings.Exists(past => KindOf(past) is not null)) return null;

        if (figure.Occupation == Occupation.Soldiery)
        {
            if (figure.Rank < MilitaryRank.Captain) return null;
            List<CampaignMemory> sieges = Sieges(world, figure, year);
            if (sieges.Count == 0) return null;

            CampaignMemory last = sieges[^1];
            return new Plan(
                OnSieges,
                last.Triumphant == true ? MemoryKind.Triumph : MemoryKind.Defeat,
                LifeStories.RecordOf(world.Battles[last.BattleId]),
                last.BattleId);
        }

        return MasterSince(figure) is int since && year - since >= MasteryYears
            ? new Plan(OnCraft, MemoryKind.Ambition, EventKind.CraftAdvanced, figure.Id)
            : null;
    }

    /// <summary>
    /// Whether what this merchant has to tell is a route book rather than the diary of a traveller.
    /// </summary>
    internal static bool KnowsRoads(WorldState world, Figure figure, int year)
    {
        if (figure.Occupation != Occupation.Merchant || Ventures(world, figure, year).Count < GoodVentures) return false;

        foreach (Artifact artifact in world.Artifacts)
        {
            if (artifact.TomeContents is { Kind: TomeContentKind.RouteBook } contents
                && contents.SubjectId == figure.Id)
            {
                return false;
            }
        }

        return true;
    }

    private static int? MasterSince(Figure figure)
    {
        if (figure.Grade < Grades.Top) return null;
        foreach (CraftStep step in figure.Grades)
        {
            if (step.Grade >= Grades.Top) return step.Year;
        }

        return null;
    }

    /// <summary>The sieges somebody stood at that were over by a year, in the order they began.</summary>
    private static List<CampaignMemory> Sieges(WorldState world, Figure figure, int year)
    {
        var sieges = new List<CampaignMemory>();
        foreach (CampaignMemory memory in figure.Campaigns)
        {
            if (memory.BattleId.IsNone || memory.Role == CampaignRole.Ruled) continue;
            if (sieges.Exists(other => other.BattleId == memory.BattleId)) continue;

            Battle battle = world.Battles[memory.BattleId];
            if (!battle.IsSiege || !battle.IsResolved || (battle.EndYear ?? battle.Year) > year) continue;
            if (!world.Settlements.Contains(battle.SettlementId)) continue;

            sieges.Add(memory);
        }

        return sieges;
    }

    /// <summary>The ventures of a merchant that ended well, in order.</summary>
    private static List<FigureUndertaking> Ventures(WorldState world, Figure figure, int year) =>
        figure.Undertakings
            .Where(goal => goal.Kind == UndertakingKind.TradeVenture
                && goal.State == UndertakingState.Succeeded
                && goal.EndYear <= year
                && world.TradeRoutes.Contains(goal.TargetId))
            .ToList();

    // -----------------------------------------------------------------------
    // The books
    // -----------------------------------------------------------------------

    internal static TomeContents Siegecraft(WorldState world, Figure figure, int year)
    {
        Pronouns p = Pronouns.Of(figure);
        List<CampaignMemory> stood = Sieges(world, figure, year);
        List<CampaignMemory> told = stood.TakeLast(Told).ToList();

        var lines = new List<string> { "This is a book on sieges, by somebody who stood at " + Times(stood.Count) + "." };
        var refs = new List<EntityId> { figure.Id };
        var lessons = new List<string>();
        foreach (CampaignMemory memory in told)
        {
            Battle siege = world.Battles[memory.BattleId];
            bool outside = memory.SideId == siege.AttackerId;
            string deed = memory.Role switch
            {
                CampaignRole.Commanded when outside => "led the besiegers",
                CampaignRole.Commanded => "held the town",
                CampaignRole.EnduredSiege => "was inside the walls",
                _ => "fought",
            };
            lines.Add("In " + Number(siege.Year) + " " + p.He + " " + deed + " at the " + siege.Name + ".");
            refs.Add(siege.Id);
            refs.Add(siege.SettlementId);

            Commander(siege.AttackerCommanderId, " led the besiegers.");
            Commander(siege.DefenderCommanderId, " held the town.");
            lines.Add(siege.SiegeOutcome switch
            {
                SiegeOutcome.Carried when siege.Sacked => "The town was taken and sacked.",
                SiegeOutcome.Carried => "The town was taken.",
                SiegeOutcome.Relieved => "The siege was broken in the field.",
                _ => "The besiegers went home.",
            });

            string lesson = siege.SiegeOutcome switch
            {
                SiegeOutcome.Carried when outside =>
                    "It teaches where a wall gives first, and how to keep ladders out of sight until the hour.",
                SiegeOutcome.Carried =>
                    "It teaches which gate to brick up, and what to do in the streets once the wall is lost.",
                SiegeOutcome.Relieved when outside =>
                    "It teaches that whoever sits before a town must watch the road behind them.",
                SiegeOutcome.Relieved =>
                    "It teaches how to send word through the lines, and when to open the gate and go out.",
                _ when outside =>
                    "It teaches how much an army eats in a month, and when to strike the tents.",
                _ => "It teaches how to share out bread and water so that the last week is like the first.",
            };
            if (!lessons.Contains(lesson)) lessons.Add(lesson);
        }

        return Book(
            TomeContentKind.SiegeManual,
            figure,
            year,
            null,
            stood.Select(memory => memory.BattleId),
            Tomes.Section("The sieges", string.Join(" ", lines), refs),
            Tomes.Section("Lessons", string.Join(" ", lessons), new List<EntityId> { figure.Id }));

        // The writer's own part is said already, and is not said again as somebody else's.
        void Commander(EntityId id, string part)
        {
            if (id == figure.Id || !world.Figures.Contains(id)) return;

            lines.Add(world.NameOf(id) + part);
            refs.Add(id);
        }
    }

    internal static TomeContents Handbook(WorldState world, Figure figure, int year)
    {
        Pronouns p = Pronouns.Of(figure);
        CraftStep admitted = figure.Grades.First(step => step.Grade >= Grades.Top);
        var refs = new List<EntityId> { figure.Id };
        var lines = new List<string>
        {
            "This is a book on the craft of the " + Crafts.Label(figure.Craft) + ".",
            "In " + Number(admitted.Year) + " " + p.He + " was made a " + Grades.Phrase(admitted.Grade, figure.Craft)
                + (world.Settlements.Contains(admitted.SettlementId) ? " at " + world.NameOf(admitted.SettlementId) : "")
                + ".",
        };
        refs.Add(admitted.SettlementId);

        List<EntityId> pupils = figure.Mentorships
            .Where(tie => tie.MentorId == figure.Id && tie.StartYear <= year)
            .Select(tie => tie.ApprenticeId)
            .Distinct()
            .Take(Told)
            .ToList();
        if (pupils.Count > 0)
        {
            lines.Add(p.Subject + " taught " + Tomes.Join(pupils.Select(world.NameOf).ToList()) + ".");
            refs.AddRange(pupils);
        }

        var works = new List<EntityId>();
        foreach (Artifact work in world.Artifacts)
        {
            if (work.CreatorId != figure.Id || work.CreatedYear > year || work.Kind == ArtifactKind.Tome) continue;

            works.Add(work.Id);
            if (works.Count > Told) continue;

            lines.Add("In " + Number(work.CreatedYear) + " " + p.He + " made the " + work.Name + ".");
            refs.Add(work.Id);
        }

        return Book(
            TomeContentKind.CraftManual,
            figure,
            year,
            figure.Craft,
            works.Count > 0 ? works : new List<EntityId> { admitted.SettlementId },
            Tomes.Section("The craft", string.Join(" ", lines), refs),
            Tomes.Section("Lessons", Lesson(figure.Craft), new List<EntityId> { figure.Id }));
    }

    internal static TomeContents Roads(WorldState world, Figure figure, int year)
    {
        Pronouns p = Pronouns.Of(figure);
        List<EntityId> routes = Ventures(world, figure, year).Select(goal => goal.TargetId).Distinct().ToList();
        var lines = new List<string> { "This is a book of the roads " + figure.FullName + " traded on." };
        var refs = new List<EntityId> { figure.Id };
        var towns = new List<Settlement>();
        var lessons = new List<string>();

        foreach (EntityId id in routes.Take(Told))
        {
            TradeRoute route = world.TradeRoutes[id];
            Settlement from = world.Settlements[route.SettlementAId];
            Settlement to = world.Settlements[route.SettlementBId];
            lines.Add("One goes from " + from.Name + " to " + to.Name + ", " + route.Mode switch
            {
                TradeRouteMode.River => "by river",
                TradeRouteMode.Coastal => "along the coast",
                _ => "overland",
            } + ".");
            refs.Add(id);
            refs.Add(from.Id);
            refs.Add(to.Id);
            if (!towns.Contains(from)) towns.Add(from);
            if (!towns.Contains(to)) towns.Add(to);

            int trips = figure.Journeys.Count(trip =>
                trip.Kind == JourneyKind.Trade && trip.ViaId == id && trip.Year <= year);
            if (trips > 1) lines.Add(p.Subject + " took it " + Number(trips) + " times.");
            if (route.EndedYear is int ended && ended <= year) lines.Add("Nobody has used it since " + Number(ended) + ".");

            string lesson = route.Mode switch
            {
                TradeRouteMode.River => "It teaches where to leave the river, and what the ferrymen should be paid.",
                TradeRouteMode.Coastal => "It teaches which headlands to pass by daylight, and where to wait out a wind.",
                _ => "It teaches how far a loaded cart goes in a day, and which inns to sleep in.",
            };
            if (!lessons.Contains(lesson)) lessons.Add(lesson);
        }

        foreach (Settlement town in towns)
        {
            if (town.Specialization == SettlementSpecialization.None) continue;
            lessons.Add(town.Name + " is known for " + Specializations.Label(town.Specialization) + ".");
        }

        return Book(
            TomeContentKind.RouteBook,
            figure,
            year,
            null,
            routes,
            Tomes.Section("The roads", string.Join(" ", lines), refs),
            Tomes.Section("Lessons", string.Join(" ", lessons), towns.Select(town => town.Id).Prepend(figure.Id).ToList()));
    }

    private static TomeContents Book(
        TomeContentKind kind,
        Figure figure,
        int year,
        Craft? craft,
        IEnumerable<EntityId> grounds,
        params TomeSection[] sections) =>
        new(kind, figure.Id, EntityId.None, sections, year)
        {
            Teaches = new TomeTeaching(craft, grounds.ToList()),
        };

    /// <summary>One thing an old hand at each trade would think worth the ink.</summary>
    private static string Lesson(Craft craft) => craft switch
    {
        Craft.Smith => "It teaches the colours of hot iron, and which of them is too late.",
        Craft.Armourer => "It teaches where a plate must be thick, and where it may be light.",
        Craft.Goldsmith => "It teaches how to try gold on a stone, and how to beat it into leaf.",
        Craft.Mason => "It teaches how to read the bed of a stone, and how to turn an arch.",
        Craft.Carpenter => "It teaches how long each timber must dry, and joints that need no nail.",
        Craft.Shipwright => "It teaches how to choose a keel, and how to make a hull tight.",
        Craft.Sailor => "It teaches the signs of a change of wind, and how to find land by birds.",
        Craft.Weaver => "It teaches how to set a warp, and how to hide a broken thread.",
        Craft.Dyer => "It teaches which roots give red, and how to keep a colour from running.",
        Craft.Tanner => "It teaches how long a hide must lie in bark, and how to know good leather by the bend.",
        Craft.Potter => "It teaches how to clean clay, and how to judge a kiln through the spy-hole.",
        Craft.CharcoalBurner => "It teaches how to stack a clamp, and what the colour of its smoke means.",
        Craft.Glassblower => "It teaches which sand is clean enough, and how slowly glass must cool.",
        Craft.Cooper => "It teaches how to split staves along the grain, and how to bend them over fire.",
        Craft.Wheelwright => "It teaches which wood for the hub, which for the spokes, and which for the rim.",
        Craft.Miller => "It teaches how to dress a millstone, and how to hear when it runs dry.",
        Craft.Baker => "It teaches how to keep a leaven alive, and how to feel the heat of an oven by hand.",
        Craft.Brewer => "It teaches when to stop the malt, and why the vat must be scalded.",
        Craft.Salter => "It teaches how to draw brine, and how to rake salt without the bitter part.",
        Craft.Bookbinder => "It teaches how to sew quires on cords, and how to keep worms out of the boards.",
        Craft.Apothecary => "It teaches which herbs are gathered before dawn, and which cure kills in a double measure.",
        _ => "It teaches how to choose good stuff, and how to keep a good name.",
    };

    private static string Times(int count) => count == 1 ? "one" : Number(count) + " of them";

    private static string Number(int value) => value.ToString(CultureInfo.InvariantCulture);
}
