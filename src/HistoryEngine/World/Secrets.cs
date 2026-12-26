using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Events;

namespace HistoryEngine.World;

/// <summary>What a secret is behind. Explicit values: part of the export.</summary>
public enum SecretKind
{
    Murder = 0,

    /// <summary>A plot nobody ever heard of.</summary>
    Plot = 1,

    /// <summary>How a plot came to be known.</summary>
    Informer = 2,
    Road = 3,
    Theft = 4,

    /// <summary>A thing left behind when a town was.</summary>
    LeftBehind = 5,
    Revolt = 6,
    Fire = 7,
    Heresy = 8,
    Conversion = 9,
    Schism = 10,
    Crown = 11,
    Deathbed = 12,
    Gate = 13,
    War = 14,
    Well = 15,
    Hunger = 16,

    /// <summary>Somebody passed over for a post.</summary>
    Chair = 17,

    /// <summary>Goods over a closed border.</summary>
    Goods = 18,
}

/// <summary>One thing that can be found and read, on the way to a secret.</summary>
/// <param name="Kind">What it is. The words are in the viewer, by this and <paramref name="Line"/>.</param>
/// <param name="AtId">Who or what holds it.</param>
/// <param name="AboutId">The town somebody left, or the dead somebody mourns.</param>
/// <param name="EventId">What the chronicle says of it, or -1.</param>
public sealed record SecretClue(string Kind, int Line, EntityId AtId, EntityId WhoId, EntityId AboutId, int Year, int EventId);

/// <summary>What happened behind an event, and how a reader may come to it.</summary>
/// <param name="WhoId">Whoever did it or let it happen, where one person did.</param>
/// <param name="OtherId">The realm behind it, where one was.</param>
/// <param name="Truth">With the kind, the sentence that says it.</param>
/// <param name="Recorded">The history itself holds it: nothing was made up but the words.</param>
/// <param name="Group">The hidden group behind it, or -1.</param>
/// <param name="LiarId">Who says otherwise, in public.</param>
/// <param name="Next">The secret its trail goes on to, or -1.</param>
public sealed record Secret(
    SecretKind Kind, int Year, EntityId PlaceId, EntityId SubjectId, EntityId WhoId, EntityId OtherId, string Truth, bool Recorded,
    int Group, IReadOnlyList<EntityId> Knows, EntityId LiarId, int Cover, IReadOnlyList<int> Events, IReadOnlyList<SecretClue> Clues, int Next);

public sealed record SecretMember(EntityId FigureId, string Role, int Year);

/// <summary>A hidden group as the reader meets it.</summary>
/// <param name="Aim">With the kind, what they want.</param>
/// <param name="Acted">It acted in the run. The others are only a way to explain what happened.</param>
/// <param name="Events">What is laid at its door.</param>
public sealed record SecretGroup(
    HiddenGroupKind Kind, string Key, string Name, EntityId TownId, int Aim, int Year, int? EndedYear, HiddenGroupEnd End, bool Acted,
    IReadOnlyList<SecretMember> Members, IReadOnlyList<int> Events);

public sealed record SecretsOfAWorld(IReadOnlyList<SecretGroup> Groups, IReadOnlyList<Secret> All);

/// <summary>
/// What nobody says aloud: a truth behind some of the events, who knows it, who lies about it, and a trail to it.
/// </summary>
/// <remarks>
/// <para><b>Behind a fact, and never against it.</b> A secret starts from an event and explains it. It does not deny
/// anything the history holds. Where the history knows more than its chronicle says, as with a plot that was
/// dropped or the name of an informer, the truth is that, and <see cref="Secret.Recorded"/> says so.</para>
///
/// <para><b>A trail of real things.</b> Each clue rests on somebody or something of the world that was there: a
/// person who moved away the year after, a post granted, a grave, a book kept in that town. Only what is said to be
/// odd about it is made up. The last clue is the nearest to the truth and still does not say it.</para>
///
/// <para>Read off the finished history for the export. The words are in the viewer's language files, by the names
/// used here.</para>
/// </remarks>
internal static class Secrets
{
    private const int Adult = 18;

    /// <summary>Whether a truth needs one person who did it, or a foreign court.</summary>
    [Flags]
    internal enum Needs
    {
        Nothing = 0,
        Person = 1,
        Realm = 2,
        Group = 4,
    }

    internal static readonly (SecretKind Kind, string Truth, Needs Needs)[] Truths =
    {
        (SecretKind.Murder, "Opened", Needs.Person),
        (SecretKind.Murder, "Paid", Needs.Realm),
        (SecretKind.Murder, "Warned", Needs.Person),
        (SecretKind.Murder, "Away", Needs.Person),
        (SecretKind.Murder, "Group", Needs.Group),
        (SecretKind.Murder, "GroupTwo", Needs.Group),
        (SecretKind.Murder, "GroupThree", Needs.Group),
        (SecretKind.Murder, "GroupFour", Needs.Group),
        (SecretKind.Plot, "Kill", Needs.Person),
        (SecretKind.Plot, "Unseat", Needs.Person),
        (SecretKind.Informer, "Informer", Needs.Person),
        (SecretKind.Informer, "Overheard", Needs.Person),
        (SecretKind.Informer, "Bill", Needs.Person),
        (SecretKind.Road, "Sold", Needs.Person),
        (SecretKind.Road, "Letters", Needs.Person),
        (SecretKind.Road, "Escort", Needs.Person),
        (SecretKind.Road, "Paid", Needs.Realm),
        (SecretKind.Road, "Group", Needs.Group),
        (SecretKind.Road, "GroupTwo", Needs.Group),
        (SecretKind.Theft, "Sold", Needs.Person),
        (SecretKind.Theft, "Pledged", Needs.Person),
        (SecretKind.Theft, "Shown", Needs.Person),
        (SecretKind.Theft, "Group", Needs.Group),
        (SecretKind.Theft, "GroupTwo", Needs.Group),
        (SecretKind.Theft, "GroupThree", Needs.Group),
        (SecretKind.LeftBehind, "Walled", Needs.Person),
        (SecretKind.LeftBehind, "Bed", Needs.Person),
        (SecretKind.LeftBehind, "Unsaid", Needs.Person),
        (SecretKind.Revolt, "Paid", Needs.Realm),
        (SecretKind.Revolt, "Granary", Needs.Nothing),
        (SecretKind.Revolt, "Order", Needs.Person),
        (SecretKind.Revolt, "Group", Needs.Group),
        (SecretKind.Revolt, "GroupTwo", Needs.Group),
        (SecretKind.Revolt, "GroupThree", Needs.Group),
        (SecretKind.Fire, "Rolls", Needs.Person),
        (SecretKind.Fire, "Lamp", Needs.Person),
        (SecretKind.Fire, "Watch", Needs.Person),
        (SecretKind.Fire, "Group", Needs.Group),
        (SecretKind.Heresy, "Wrote", Needs.Person),
        (SecretKind.Heresy, "Names", Needs.Person),
        (SecretKind.Heresy, "Group", Needs.Group),
        (SecretKind.Conversion, "Dream", Needs.Person),
        (SecretKind.Conversion, "Debt", Needs.Nothing),
        (SecretKind.Schism, "Seat", Needs.Person),
        (SecretKind.Schism, "Letter", Needs.Person),
        (SecretKind.Schism, "Group", Needs.Group),
        (SecretKind.Crown, "Line", Needs.Person),
        (SecretKind.Crown, "Oath", Needs.Person),
        (SecretKind.Crown, "Group", Needs.Group),
        (SecretKind.Deathbed, "Days", Needs.Person),
        (SecretKind.Deathbed, "Seal", Needs.Person),
        (SecretKind.Deathbed, "Name", Needs.Person),
        (SecretKind.Deathbed, "Group", Needs.Group),
        (SecretKind.Gate, "Postern", Needs.Person),
        (SecretKind.Gate, "Signal", Needs.Person),
        (SecretKind.Gate, "Group", Needs.Group),
        (SecretKind.War, "Letter", Needs.Person),
        (SecretKind.War, "Purse", Needs.Nothing),
        (SecretKind.War, "Group", Needs.Group),
        (SecretKind.Well, "Knew", Needs.Person),
        (SecretKind.Well, "Hides", Needs.Person),
        (SecretKind.Hunger, "Sold", Needs.Person),
        (SecretKind.Hunger, "Sand", Needs.Person),
        (SecretKind.Hunger, "Group", Needs.Group),
        (SecretKind.Hunger, "GroupTwo", Needs.Group),
        (SecretKind.Chair, "Burned", Needs.Person),
        (SecretKind.Chair, "Price", Needs.Person),
        (SecretKind.Goods, "Officer", Needs.Person),
        (SecretKind.Goods, "Both", Needs.Nothing),
        (SecretKind.Goods, "Group", Needs.Group),
        (SecretKind.Goods, "GroupTwo", Needs.Group),
    };

    /// <summary>How many ways each kind of clue can be told. The last clue of a trail is told by its truth instead.</summary>
    internal static readonly (string Kind, int Lines)[] ClueLines =
    {
        ("Moved", 5), ("Office", 5), ("Wedding", 4), ("Grave", 5), ("Journey", 5), ("Book", 5), ("Work", 4), ("House", 4), ("Shrine", 4),
        ("Road", 4), ("Maker", 4), ("Kin", 5), ("Wall", 4), ("Ledger", 6), ("Stone", 5), ("Witness", 8), ("Sign", 7),
    };

    /// <summary>The clue nearest to the truth, by the truth. It has one line.</summary>
    internal const string Tell = "Tell";

    /// <summary>Ways to say what is said instead, for each kind of secret.</summary>
    internal const int Covers = 3;

    internal const int Aims = 5;

    internal static readonly string[] Roles = { "Founder", "Purse", "Hand", "Ear" };

    /// <summary>What each kind of group could be behind.</summary>
    private static readonly SecretKind[][] Deeds =
    {
        new[] { SecretKind.Murder, SecretKind.Road, SecretKind.Revolt, SecretKind.Fire, SecretKind.Theft },
        new[] { SecretKind.Goods, SecretKind.Hunger, SecretKind.Road, SecretKind.Theft },
        new[] { SecretKind.Heresy, SecretKind.Schism, SecretKind.Theft, SecretKind.Fire, SecretKind.Murder, SecretKind.Revolt },
        new[] { SecretKind.Murder, SecretKind.Crown, SecretKind.Deathbed, SecretKind.War, SecretKind.Gate, SecretKind.Theft },
    };

    private sealed record Seed(
        SecretKind Kind, int Year, Settlement Place, EntityId SubjectId, EntityId RealmId, int[] Events, string? Truth = null, EntityId WhoId = default)
    {
        public int Group { get; set; } = -1;
    }

    private sealed class Draft
    {
        public Draft(SecretGroup group) => Group = group;

        public SecretGroup Group { get; }

        public List<Seed> Seeds { get; } = new();
    }

    internal static SecretsOfAWorld Of(WorldState world)
    {
        var known = new Known(world);
        List<Seed> seeds = Gather(world, known);
        List<Draft> groups = Groups(world, known, seeds);

        var used = new DetMap<string, int>(StringComparer.Ordinal);
        var secrets = new List<Secret>();
        foreach (Seed seed in Chosen(world, seeds, groups))
        {
            if (Tellable(world, known, groups, seed, used) is { } secret) secrets.Add(secret);
        }

        return new SecretsOfAWorld(groups.ConvertAll(one => one.Group), Linked(secrets));
    }

    // -----------------------------------------------------------------------
    // Who was where
    // -----------------------------------------------------------------------

    /// <summary>Who lived in a town in a year, what befell each of them, and what was kept there.</summary>
    private sealed class Known
    {
        private readonly WorldState _world;

        private readonly DetMap<EntityId, List<(Figure Who, int From, int To)>> _dwellers = new();

        private readonly DetMap<EntityId, List<HistoryEvent>> _lives = new();

        private readonly DetMap<EntityId, List<(Artifact Thing, int From, int To)>> _things = new();

        private readonly DetMap<EntityId, List<(Figure Who, int From, int To)>> _governors = new();

        public Known(WorldState world)
        {
            _world = world;
            foreach (Figure figure in world.Figures)
            {
                int end = figure.DeathYear ?? world.EndYear;
                for (int i = 0; i < figure.Residences.Count; i++)
                {
                    int to = i + 1 < figure.Residences.Count ? figure.Residences[i + 1].FromYear : end;
                    if (!figure.Residences[i].SettlementId.IsNone) Add(_dwellers, figure.Residences[i].SettlementId, (figure, figure.Residences[i].FromYear, to));
                }

                foreach (OfficeHolding office in figure.Offices)
                {
                    if (office.Kind == OfficeKind.Governor && !office.ScopeId.IsNone) Add(_governors, office.ScopeId, (figure, office.FromYear, office.ToYear ?? end));
                }
            }

            foreach (Artifact thing in world.Artifacts)
            {
                // Only what can still be looked at.
                if (!thing.IsExtant || HiddenGroups.OffLimits(world, thing.Id)) continue;
                for (int i = 0; i < thing.Provenance.Count; i++)
                {
                    int to = i + 1 < thing.Provenance.Count ? thing.Provenance[i + 1].Year : world.EndYear;
                    if (!thing.Provenance[i].SettlementId.IsNone) Add(_things, thing.Provenance[i].SettlementId, (thing, thing.Provenance[i].Year, to));
                }
            }

            foreach (HistoryEvent entry in world.Chronicle.Events)
            {
                if (entry.Kind is EventKind.FigureMoved or EventKind.OfficeGranted or EventKind.FigureMarried or EventKind.FigureDied or EventKind.JourneyMade)
                {
                    Add(_lives, entry.Subject, entry);
                }
            }
        }

        private static void Add<T>(DetMap<EntityId, List<T>> into, EntityId key, T value)
        {
            if (!into.TryGetValue(key, out List<T>? held)) into[key] = held = new List<T>();
            held!.Add(value);
        }

        public IReadOnlyList<HistoryEvent> LifeOf(EntityId figure) =>
            _lives.TryGetValue(figure, out List<HistoryEvent>? held) ? held! : Array.Empty<HistoryEvent>();

        /// <summary>Grown people living there that year, of whom something may be made up.</summary>
        public List<Figure> In(EntityId town, int year)
        {
            var found = new List<Figure>();
            if (!_dwellers.TryGetValue(town, out var held)) return found;
            foreach ((Figure who, int from, int to) in held!)
            {
                if (from > year || to < year || who.AgeIn(year) < Adult || found.Contains(who)) continue;
                if (!HiddenGroups.OffLimits(_world, who.Id)) found.Add(who);
            }

            return found;
        }

        public Artifact? ThingIn(EntityId town, int year, bool book, EntityId not, IRng rng)
        {
            var found = new List<Artifact>();
            if (_things.TryGetValue(town, out var held))
            {
                foreach ((Artifact thing, int from, int to) in held!)
                {
                    if (from <= year && to >= year && (thing.Kind == ArtifactKind.Tome) == book && thing.Id != not) found.Add(thing);
                }
            }

            return found.Count == 0 ? null : found[rng.NextInt(found.Count)];
        }

        public Figure? GovernorOf(EntityId town, int year)
        {
            if (!_governors.TryGetValue(town, out var held)) return null;
            foreach ((Figure who, int from, int to) in held!)
            {
                if (from <= year && to >= year && !HiddenGroups.OffLimits(_world, who.Id)) return who;
            }

            return null;
        }
    }

    // -----------------------------------------------------------------------
    // What there is to hide
    // -----------------------------------------------------------------------

    private static List<Seed> Gather(WorldState world, Known known)
    {
        var seeds = new List<Seed>();
        foreach (HistoryEvent entry in world.Chronicle.Events)
        {
            if (Read(world, entry) is { } seed) seeds.Add(seed);
        }

        foreach (Figure leader in world.Figures)
        {
            foreach (FigurePlot plot in leader.Plots)
            {
                if (plot.LeaderId != leader.Id || plot.WasKnown || plot.IsOpen || !world.Settlements.Contains(plot.PlaceId)) continue;
                seeds.Add(new Seed(
                    SecretKind.Plot, plot.StartYear, world.Settlements[plot.PlaceId], plot.TargetId, plot.RealmId, Array.Empty<int>(),
                    plot.Objective == PlotObjective.Depose ? "Unseat" : "Kill", leader.Id));
            }
        }

        seeds.RemoveAll(seed => HiddenGroups.OffLimits(world, seed.Place) || HiddenGroups.OffLimits(world, seed.SubjectId)
            || HiddenGroups.OffLimits(world, seed.RealmId) || HiddenGroups.OffLimits(world, seed.WhoId));
        return seeds.OrderBy(seed => seed.Year).ThenBy(seed => seed.Kind).ThenBy(seed => seed.SubjectId).ToList();
    }

    private static Seed? Read(WorldState world, HistoryEvent entry)
    {
        switch (entry.Kind)
        {
            case EventKind.FigureDied:
                Figure dead = world.Figures[entry.Subject];
                if (Home(world, dead) is not { } home) return null;
                if (dead.DeathCause is DeathCause.Assassination or DeathCause.Poisoning)
                {
                    // Whoever opened a door without knowing what for is in the plot, and nowhere in the chronicle.
                    FigurePlot? plot = PlotAgainst(world, dead, entry.Year, EventKind.FigureDied);
                    EntityId used = plot?.Members.Find(member => !member.Witting)?.FigureId ?? EntityId.None;
                    return used.IsNone
                        ? At(SecretKind.Murder, home, dead.Id)
                        : At(SecretKind.Murder, home, dead.Id) with { Truth = "Opened", WhoId = used };
                }

                return dead.DeathCause is DeathCause.Illness or DeathCause.OldAge && dead.Offices.Exists(office => office.Kind == OfficeKind.Ruler && office.ToYear == entry.Year)
                    ? At(SecretKind.Deathbed, home, dead.Id)
                    : null;

            case EventKind.ConspiracyExposed when Town(entry.Location) is { } court:
                EntityId informer = PlotAgainst(world, world.Figures[entry.Object], entry.Year, EventKind.ConspiracyExposed)?.BetrayerId ?? EntityId.None;
                return informer.IsNone
                    ? At(SecretKind.Informer, court, entry.Subject)
                    : At(SecretKind.Informer, court, entry.Subject) with { Truth = "Informer", WhoId = informer };

            case EventKind.JourneyWaylaid when Town(entry.Location) is { } to && Robbed(entry.DataValue("cause")):
                return At(SecretKind.Road, to, entry.Subject);

            case EventKind.ArtifactLost or EventKind.ThingStolen when Town(entry.Location) is { } keeper:
                Artifact thing = world.Artifacts[entry.Subject];
                LossFate? fate = thing.Provenance.Find(one => one.Fate is not null && one.Year == entry.Year)?.Fate;
                return fate switch
                {
                    LossFate.Taken => At(SecretKind.Theft, keeper, thing.Id),
                    LossFate.LeftBehind => At(SecretKind.LeftBehind, keeper, thing.Id),
                    _ => null,
                };

            case EventKind.RevoltBroke or EventKind.RisingStirred: return Here(SecretKind.Revolt);
            case EventKind.TownBurned: return Here(SecretKind.Fire);
            case EventKind.WaterSickened: return Here(SecretKind.Well);
            case EventKind.SettlementFamine: return Here(SecretKind.Hunger);
            case EventKind.GoodsSmuggled: return Here(SecretKind.Goods);
            case EventKind.SettlementSacked or EventKind.SettlementOccupied when world.Settlements[entry.Subject].IsFortified:
                return Here(SecretKind.Gate);
            case EventKind.HeresyTried or EventKind.HeresyEnded when Town(entry.Location) is { } origin:
                return At(SecretKind.Heresy, origin, entry.Kind == EventKind.HeresyEnded ? entry.Subject : entry.Extra?.FirstOrDefault() ?? EntityId.None);
            case EventKind.StateFaithChanged when Town(entry.Location) is { } seat:
                return At(SecretKind.Conversion, seat, entry.Subject);
            case EventKind.ReligionSchism when Town(entry.Location) is { } split:
                return At(SecretKind.Schism, split, entry.Subject);
            case EventKind.SuccessionDisputed when Town(entry.Location) is { } throne:
                return At(SecretKind.Crown, throne, entry.Subject);
            case EventKind.OfficePassedOver when Town(entry.Location) is { } bench:
                return At(SecretKind.Chair, bench, entry.Subject);
            case EventKind.WarDeclared when Town(world.Civilizations[entry.Subject].CapitalId) is { } capital && capital.FoundedYear <= entry.Year
                && !HiddenGroups.OffLimits(world, entry.Object):
                return At(SecretKind.War, capital, entry.Object);
            case EventKind.TradeRouteClosed when entry.DataValue("cause") == "when war closed the way" && Town(entry.Object) is { } end:
                return At(SecretKind.Goods, end, end.Id);
            default: return null;
        }

        Settlement? Town(EntityId id) => world.Settlements.Contains(id) ? world.Settlements[id] : null;
        Seed Here(SecretKind kind) => At(kind, world.Settlements[entry.Subject], entry.Subject);
        Seed At(SecretKind kind, Settlement place, EntityId subject) =>
            new(kind, entry.Year, place, subject, place.CivilizationId, new[] { entry.Id });
    }

    private static Settlement? Home(WorldState world, Figure figure)
    {
        EntityId id = !figure.ResidenceSettlementId.IsNone ? figure.ResidenceSettlementId : figure.BirthSettlementId;
        return world.Settlements.Contains(id) ? world.Settlements[id] : null;
    }

    private static FigurePlot? PlotAgainst(WorldState world, Figure target, int year, EventKind end)
    {
        foreach (Figure leader in world.Figures)
        {
            foreach (FigurePlot plot in leader.Plots)
            {
                if (plot.TargetId != target.Id || plot.EndYear != year) continue;
                if (end == EventKind.ConspiracyExposed ? plot.Outcome is PlotOutcome.Betrayed or PlotOutcome.Exposed : plot.Outcome == PlotOutcome.Succeeded) return plot;
            }
        }

        return null;
    }

    private static bool Robbed(string? cause) => cause is not null
        && (cause.StartsWith("set upon", StringComparison.Ordinal) || cause.StartsWith("robbed", StringComparison.Ordinal) || cause.StartsWith("taken by armed", StringComparison.Ordinal));

    // -----------------------------------------------------------------------
    // Hidden groups
    // -----------------------------------------------------------------------

    private static List<Draft> Groups(WorldState world, Known known, List<Seed> seeds)
    {
        var drafts = new List<Draft>();
        var taken = new List<string>();
        IRng rng = world.Root.Fork("secrets.groups");

        // First those that did something in the run.
        foreach (HiddenGroup group in world.Features.Plots?.All ?? new List<HiddenGroup>())
        {
            taken.Add(group.Key);
            if (group.Acts.Count == 0) continue;
            var members = new List<SecretMember>();
            foreach (KeyValuePair<EntityId, int> member in group.Members)
            {
                members.Add(new SecretMember(member.Key, Roles[Math.Min(members.Count, Roles.Length - 1)], member.Value));
            }

            var events = new List<int>();
            foreach (HiddenAct act in group.Acts)
            {
                foreach (HistoryEvent entry in world.Chronicle.Events)
                {
                    if (entry.Year == act.Year && entry.Kind == act.Kind && entry.Subject == act.Subject) events.Add(entry.Id);
                }
            }

            var draft = new Draft(new SecretGroup(
                group.Kind, group.Key, HiddenGroups.NameOf(group.Key), group.TownId, rng.Fork("aim", taken.Count).NextInt(Aims), group.Year,
                group.EndedYear, group.End, true, members, events));
            foreach (HiddenAct act in group.Acts)
            {
                // A killing is told twice in the chronicle, and it is the death that has a secret.
                Seed? deed = seeds.Find(seed => seed.Group < 0 && seed.Year == act.Year && seed.SubjectId == act.Subject
                    && seed.Kind is SecretKind.Murder or SecretKind.Theft or SecretKind.Goods or SecretKind.Revolt);
                if (deed is null) continue;
                deed.Group = drafts.Count;
                draft.Seeds.Add(deed);
            }

            drafts.Add(draft);
        }

        // Then a few that would explain the rest, spread over the years and the realms.
        int years = world.EndYear - world.StartYear + 1;
        int wanted = Math.Clamp(years / 45, 2, 20) - drafts.Count;
        var kinds = new int[Deeds.Length];
        var realms = new DetMap<EntityId, int>();
        for (int i = 0; i < wanted; i++)
        {
            int from = world.StartYear + (int)((long)years * i / wanted), to = world.StartYear + (int)((long)years * (i + 1) / wanted);
            IRng own = rng.Fork("inferred", i);
            int kind = 0;
            for (int k = 1; k < kinds.Length; k++) if (kinds[k] < kinds[kind]) kind = k;
            Seed? first = null;
            for (int turn = 0; turn < kinds.Length && first is null; turn++)
            {
                List<Seed> fit = seeds.FindAll(seed => Fits(seed, kind) && seed.Year >= from && seed.Year < to && known.In(seed.Place.Id, seed.Year).Count >= 2);
                if (fit.Count > 0) first = own.Fork("first", turn).PickWeighted(fit, seed => Odd(seed.Kind) / (1.0 + (3.0 * realms.GetOrDefault(seed.RealmId, 0))));
                else kind = (kind + 1) % kinds.Length;
            }

            if (first is null || HiddenGroups.Fresh((HiddenGroupKind)kind, taken, own.Fork("name")) is not { } name) continue;
            if (Inferred(world, known, seeds, first, name, own) is not { } draft) continue;
            foreach (Seed seed in draft.Seeds) seed.Group = drafts.Count;
            taken.Add(name.Key);
            kinds[kind]++;
            realms[first.RealmId] = realms.GetOrDefault(first.RealmId, 0) + 1;
            drafts.Add(draft);
        }

        return drafts;
    }

    private static bool Fits(Seed seed, int kind) => seed.Group < 0 && seed.Truth is null && Array.IndexOf(Deeds[kind], seed.Kind) >= 0;

    /// <summary>Common things weigh little, so that robbers and lean years are not behind every group.</summary>
    private static double Odd(SecretKind kind) => kind switch
    {
        SecretKind.Hunger => 0.1,
        SecretKind.Road => 0.25,
        _ => 1.0,
    };

    private static Draft? Inferred(WorldState world, Known known, List<Seed> seeds, Seed first, HiddenName name, IRng rng)
    {
        int reach = 45;
        var near = new List<Seed>();
        foreach (Seed seed in seeds)
        {
            if (seed == first || !Fits(seed, (int)name.Kind) || seed.RealmId != first.RealmId) continue;
            if (Math.Abs(seed.Year - first.Year) <= reach) near.Add(seed);
        }

        var deeds = new List<Seed> { first };
        int more = rng.Fork("how many").NextInt(1, 4);
        for (int i = 0; i < more && near.Count > 0; i++)
        {
            Seed next = rng.Fork("deed", i).PickWeighted(near, seed => Odd(seed.Kind) * (seed.Place.Id == first.Place.Id ? 4.0 : 1.0));
            deeds.Add(next);
            near.Remove(next);
        }

        deeds.Sort((a, b) => a.Year.CompareTo(b.Year));
        int began = Math.Max(world.StartYear, Math.Max(first.Place.FoundedYear, deeds[0].Year - rng.Fork("began").NextInt(1, 14)));
        int ended = deeds[deeds.Count - 1].Year + rng.Fork("ended").NextInt(3, 60);
        HiddenGroupEnd end = HiddenGroupEnd.DiedOut;
        if (first.Place.AbandonedYear is int left && left <= ended)
        {
            ended = Math.Max(left, deeds[deeds.Count - 1].Year);
            end = HiddenGroupEnd.Scattered;
        }

        bool still = ended > world.EndYear;
        var members = new List<SecretMember>();
        Join(began, 2);
        if (still) Join(world.EndYear, 2);
        else if (ended - began > 30) Join((began + ended) / 2, 1);
        if (members.Count == 0) return null;

        var draft = new Draft(new SecretGroup(
            name.Kind, name.Key, name.Name, first.Place.Id, rng.Fork("aim").NextInt(Aims), began, still ? null : ended,
            still ? HiddenGroupEnd.None : end, false, members, deeds.SelectMany(seed => seed.Events).ToArray()));
        draft.Seeds.AddRange(deeds);
        return draft;

        void Join(int year, int most)
        {
            List<Figure> fit = known.In(first.Place.Id, year);
            // Nobody joins those who killed them, and nobody who reigns needs to.
            fit.RemoveAll(one => members.Exists(member => member.FigureId == one.Id) || deeds.Exists(seed => seed.SubjectId == one.Id)
                || one.Offices.Exists(office => office.Kind == OfficeKind.Ruler) || one.AgeIn(year) > 60);
            for (int i = 0; i < most && fit.Count > 0; i++)
            {
                Figure one = rng.Fork("member", year).Fork("nth", i).PickWeighted(fit, who => 0.3 + who.Disposition.Independence);
                fit.Remove(one);
                members.Add(new SecretMember(one.Id, Roles[Math.Min(members.Count, Roles.Length - 1)], year));
            }
        }
    }

    // -----------------------------------------------------------------------
    // Which are told
    // -----------------------------------------------------------------------

    private static List<Seed> Chosen(WorldState world, List<Seed> seeds, List<Draft> groups)
    {
        int most = Math.Clamp((world.EndYear - world.StartYear + 1) / 8, 10, 90);
        var chosen = new List<Seed>();
        var towns = new DetMap<EntityId, int>();
        foreach (Draft group in groups)
        {
            for (int i = 0; i < group.Seeds.Count && i < 2; i++) Take(group.Seeds[i]);
        }

        IRng rng = world.Root.Fork("secrets.chosen");
        SecretKind[] kinds = Enum.GetValues<SecretKind>();
        var left = new List<Seed>[kinds.Length];
        for (int k = 0; k < kinds.Length; k++) left[k] = seeds.FindAll(seed => seed.Kind == kinds[k] && seed.Group < 0);
        for (int round = 0; chosen.Count < most && round < most; round++)
        {
            for (int k = 0; k < kinds.Length && chosen.Count < most; k++)
            {
                if (left[k].Count == 0) continue;
                // What is recent matters more to whoever sets a story in the last year.
                Seed seed = rng.Fork(kinds[k].ToString(), round).PickWeighted(
                    left[k], one => (one.Year > world.EndYear - 80 ? 4.0 : 1.0) * (one.Truth is null ? 1.0 : 3.0) / (1.0 + (4.0 * towns.GetOrDefault(one.Place.Id, 0))));
                left[k].Remove(seed);
                Take(seed);
            }
        }

        return chosen.OrderBy(seed => seed.Year).ThenBy(seed => seed.Kind).ThenBy(seed => seed.SubjectId).ToList();

        void Take(Seed seed)
        {
            chosen.Add(seed);
            towns[seed.Place.Id] = towns.GetOrDefault(seed.Place.Id, 0) + 1;
        }
    }

    // -----------------------------------------------------------------------
    // One secret
    // -----------------------------------------------------------------------

    private static Secret? Tellable(WorldState world, Known known, List<Draft> groups, Seed seed, DetMap<string, int> used)
    {
        IRng rng = world.Root.Fork("secrets", (int)seed.Kind).Fork("of", seed.SubjectId.ToDiscriminator()).Fork("year", seed.Year);
        List<Figure> there = known.In(seed.Place.Id, seed.Year);
        there.RemoveAll(one => one.Id == seed.SubjectId || one.Id == seed.WhoId);

        EntityId doer = seed.WhoId, other = EntityId.None;
        string? truth = seed.Truth;
        if (truth is null)
        {
            Figure? likely = Likely(world, known, there, seed, rng.Fork("who"));
            Civilization? foreign = Rumours.Disliked(world, world.Civilizations[seed.RealmId], seed.RealmId, seed.Year);
            if (foreign is not null && (foreign.FoundedYear > seed.Year || foreign.EndedYear < seed.Year || HiddenGroups.OffLimits(world, foreign.Id))) foreign = null;

            var fit = new List<string>();
            foreach ((SecretKind kind, string name, Needs needs) in Truths)
            {
                if (kind != seed.Kind || (seed.Group >= 0) != needs.HasFlag(Needs.Group)) continue;
                if ((needs.HasFlag(Needs.Person) && likely is null) || (needs.HasFlag(Needs.Realm) && foreign is null)) continue;
                // These two are only ever read out of a plot.
                if ((kind, name) is (SecretKind.Murder, "Opened") or (SecretKind.Informer, "Informer")) continue;
                fit.Add(name);
            }

            if (fit.Count == 0) return null;
            truth = Fresh("truth." + seed.Kind, fit, used, rng.Fork("truth"));
            Needs asked = Array.Find(Truths, one => one.Kind == seed.Kind && one.Truth == truth).Needs;
            if (asked.HasFlag(Needs.Person)) doer = likely!.Id;
            if (asked.HasFlag(Needs.Realm)) other = foreign!.Id;
        }

        there.RemoveAll(one => one.Id == doer);
        var knows = new List<EntityId>();
        if (seed.Group >= 0)
        {
            foreach (SecretMember member in groups[seed.Group].Group.Members)
            {
                Figure one = world.Figures[member.FigureId];
                if (member.Year <= seed.Year && (one.IsAlive || one.DeathYear >= seed.Year) && knows.Count < 3) knows.Add(one.Id);
            }
        }

        Figure? first = Likely(world, known, there, seed, rng.Fork("knows"));
        if (first is not null && knows.Count < 3 && !knows.Contains(first.Id)) knows.Add(first.Id);
        there.RemoveAll(one => knows.Contains(one.Id));

        EntityId liar = known.GovernorOf(seed.Place.Id, seed.Year)?.Id ?? EntityId.None;
        if (liar.IsNone || liar == seed.SubjectId) liar = !doer.IsNone ? doer : knows.Count > 0 ? knows[0] : EntityId.None;
        if (liar.IsNone) return null;

        List<SecretClue> clues = Trail(world, known, seed, doer, knows, there, used, rng.Fork("trail"));
        if (clues.Count < 3) return null;
        return new Secret(
            seed.Kind, seed.Year, seed.Place.Id, seed.SubjectId, doer, other, truth,
            seed.Truth is not null || (seed.Group >= 0 && groups[seed.Group].Group.Acted), seed.Group, knows, liar,
            Least("cover." + seed.Kind, Covers, used, rng.Fork("cover")), seed.Events, clues, -1);
    }

    /// <summary>Somebody whose life has a turn soon after, because that is what a reader can find.</summary>
    private static Figure? Likely(WorldState world, Known known, List<Figure> there, Seed seed, IRng rng) =>
        there.Count == 0 ? null : rng.PickWeighted(there, one => 0.4 + Turns(known, one, seed.Year).Count + (one.Offices.Count > 0 ? 0.6 : 0.0));

    /// <summary>What happened to somebody in the years right after, one of each kind.</summary>
    private static List<HistoryEvent> Turns(Known known, Figure who, int year)
    {
        var turns = new List<HistoryEvent>();
        foreach (HistoryEvent entry in known.LifeOf(who.Id))
        {
            int after = entry.Year - year;
            bool fits = entry.Kind switch
            {
                EventKind.FigureMoved => after is >= 0 and <= 3,
                EventKind.OfficeGranted => after is >= 0 and <= 4,
                EventKind.FigureMarried => after is >= 0 and <= 3,
                EventKind.FigureDied => after is >= 1 and <= 9 && who.DeathCause is (DeathCause.Illness or DeathCause.OldAge or DeathCause.Accident),
                EventKind.JourneyMade => after is 0 or 1,
                _ => false,
            };
            if (fits && !turns.Exists(one => one.Kind == entry.Kind)) turns.Add(entry);
        }

        return turns;
    }

    private static List<SecretClue> Trail(
        WorldState world, Known known, Seed seed, EntityId doer, List<EntityId> knows, List<Figure> there, DetMap<string, int> used, IRng rng)
    {
        Settlement place = seed.Place;
        var things = new List<SecretClue>();
        var people = new List<SecretClue>();
        var close = new List<SecretClue>();

        // The town, and what it kept.
        if (place.StoodToTheEnd) Found(things, "Ledger", place.Id);
        if (place.IsFortified && place.StoodToTheEnd) Found(things, "Wall", place.Id);
        if (known.ThingIn(place.Id, seed.Year, true, seed.SubjectId, rng.Fork("book")) is { } book) Found(things, "Book", book.Id);
        if (known.ThingIn(place.Id, seed.Year, false, seed.SubjectId, rng.Fork("work")) is { } work) Found(things, "Work", work.Id);
        foreach (HouseOfLetters house in world.HousesOfLetters)
        {
            if (house.SettlementId != place.Id || house.FoundedYear > seed.Year || house.EndYear < seed.Year || !house.IsStanding) continue;
            Found(things, "House", house.Id);
            break;
        }

        foreach (HolySite site in world.HolySites)
        {
            if (site.SettlementId != place.Id || site.FoundedYear > seed.Year) continue;
            Found(things, "Shrine", site.Id);
            break;
        }

        TradeRoute? road = null;
        foreach (TradeRoute route in world.TradeRoutes)
        {
            if (!route.Connects(place.Id) || route.FoundedYear > seed.Year || route.EndedYear < seed.Year) continue;
            if (HiddenGroups.OffLimits(world, route.Other(place.Id))) continue;
            if (road is null || route.PeakTraffic > road.PeakTraffic) road = route;
        }

        if (road is not null) Found(things, "Road", road.Id);

        // Those who were there.
        if (seed.SubjectId.Kind == EntityKind.Figure)
        {
            Figure subject = world.Figures[seed.SubjectId];
            foreach (EntityId id in subject.ChildIds.Concat(subject.SpouseIds))
            {
                Figure kin = world.Figures[id];
                if (kin.AgeIn(seed.Year) < 12 || kin.DeathYear <= seed.Year + 2 || id == doer || HiddenGroups.OffLimits(world, id)) continue;
                people.Add(new SecretClue("Kin", 0, id, id, subject.Id, seed.Year, -1));
                break;
            }
        }

        foreach (Figure one in there)
        {
            if (one.DeathYear <= seed.Year + 8) continue;
            string kind = one.Craft != Craft.None ? "Maker" : "Witness";
            if (!people.Exists(clue => clue.Kind == kind)) people.Add(new SecretClue(kind, 0, one.Id, one.Id, EntityId.None, seed.Year, -1));
        }

        foreach (EntityId id in knows) Life(people, world.Figures[id]);
        if (!doer.IsNone) Life(close, world.Figures[doer]);

        // One or two of each sort, the person who did it last, and no two clues of one kind.
        var chosen = new List<SecretClue>();
        int before = rng.Fork("how many").NextInt(2, 5);
        Pick(close, before >= 4 ? 2 : 1, 0);
        int persons = Math.Min(2, before - chosen.Count);
        Pick(people, persons, 1);
        Pick(things, before - chosen.Count, 2);
        if (chosen.Count < 2) Found(things, "Stone", place.Id);
        if (chosen.Count < 2) Pick(things, 2 - chosen.Count, 3);
        chosen.Reverse();

        var trail = new List<SecretClue>();
        foreach (SecretClue clue in chosen)
        {
            trail.Add(clue with { Line = Least("clue." + clue.Kind, LinesOf(clue.Kind), used, rng.Fork(clue.Kind)) });
        }

        trail.Add(seed.Group >= 0
            ? new SecretClue("Sign", Least("clue.Sign", LinesOf("Sign"), used, rng.Fork("sign")), place.Id, EntityId.None, EntityId.None, seed.Year, -1)
            : new SecretClue(Tell, 0, place.Id, EntityId.None, EntityId.None, seed.Year, -1));
        return trail;

        static int LinesOf(string kind) => Array.Find(ClueLines, one => one.Kind == kind).Lines;

        void Found(List<SecretClue> into, string kind, EntityId at) =>
            into.Add(new SecretClue(kind, 0, at, EntityId.None, EntityId.None, seed.Year, -1));

        void Life(List<SecretClue> into, Figure who)
        {
            foreach (HistoryEvent turn in Turns(known, who, seed.Year))
            {
                EntityId town = world.Settlements.Contains(turn.Location) ? turn.Location : EntityId.None;
                if (!town.IsNone && HiddenGroups.OffLimits(world, town)) continue;
                string? kind = turn.Kind switch
                {
                    EventKind.FigureMoved when !town.IsNone && town != place.Id => "Moved",
                    EventKind.OfficeGranted => "Office",
                    EventKind.FigureMarried => "Wedding",
                    EventKind.FigureDied => "Grave",
                    EventKind.JourneyMade when !town.IsNone && town != place.Id => "Journey",
                    _ => null,
                };
                if (kind is null) continue;
                if (kind == "Grave") town = Home(world, who)?.Id ?? place.Id;
                bool there = kind is "Moved" or "Grave" or "Journey" && !town.IsNone;
                into.Add(new SecretClue(kind, 0, there ? town : who.Id, who.Id, kind is "Moved" or "Journey" ? place.Id : EntityId.None, turn.Year, turn.Id));
            }
        }

        void Pick(List<SecretClue> from, int count, int turn)
        {
            for (int i = 0; i < count; i++)
            {
                List<SecretClue> left = from.FindAll(one => !chosen.Exists(had => had.Kind == one.Kind));
                if (left.Count == 0) return;
                // A holder the trail has not been to yet, and a kind the world has not used much.
                chosen.Add(rng.Fork("pick", turn).Fork("nth", i).PickWeighted(left, one =>
                    (chosen.Exists(had => had.AtId == one.AtId) ? 0.2 : 1.0) / (1.0 + used.GetOrDefault("kind." + one.Kind, 0))));
                string key = "kind." + chosen[chosen.Count - 1].Kind;
                used[key] = used.GetOrDefault(key, 0) + 1;
            }
        }
    }

    // -----------------------------------------------------------------------
    // Where a trail goes on
    // -----------------------------------------------------------------------

    /// <summary>A trail goes on to a later secret with somebody in common, or in the same town within a lifetime.</summary>
    private static List<Secret> Linked(List<Secret> secrets)
    {
        var linked = new List<Secret>();
        var reached = new HashSet<int>();
        for (int i = 0; i < secrets.Count; i++)
        {
            Secret one = secrets[i];
            int next = -1, best = 0;
            for (int j = i + 1; j < secrets.Count; j++)
            {
                if (reached.Contains(j)) continue;
                Secret to = secrets[j];
                int ties = (one.Group >= 0 && one.Group == to.Group ? 3 : 0)
                    + (People(one).Any(People(to).Contains) ? 4 : 0)
                    + (one.PlaceId == to.PlaceId && to.Year - one.Year <= 60 ? 2 : 0);
                if (ties <= best) continue;
                next = j;
                best = ties;
            }

            if (next >= 0) reached.Add(next);
            linked.Add(one with { Next = next });
        }

        return linked;

        static List<EntityId> People(Secret of)
        {
            var people = new List<EntityId>(of.Knows) { of.LiarId };
            if (!of.WhoId.IsNone) people.Add(of.WhoId);
            if (of.SubjectId.Kind == EntityKind.Figure) people.Add(of.SubjectId);
            return people;
        }
    }

    // -----------------------------------------------------------------------
    // The least used line first
    // -----------------------------------------------------------------------

    private static string Fresh(string slot, List<string> lines, DetMap<string, int> used, IRng rng)
    {
        int least = lines.Min(line => used.GetOrDefault(slot + "." + line, 0));
        string chosen = rng.Pick(lines.FindAll(line => used.GetOrDefault(slot + "." + line, 0) == least));
        used[slot + "." + chosen] = least + 1;
        return chosen;
    }

    private static int Least(string slot, int lines, DetMap<string, int> used, IRng rng)
    {
        var all = new List<string>();
        for (int i = 0; i < lines; i++) all.Add(i.ToString(System.Globalization.CultureInfo.InvariantCulture));
        return int.Parse(Fresh(slot, all, used, rng), System.Globalization.CultureInfo.InvariantCulture);
    }
}
