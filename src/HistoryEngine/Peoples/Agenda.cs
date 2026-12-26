using System.Globalization;
using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Events;
using HistoryEngine.Systems;
using HistoryEngine.World;

namespace HistoryEngine.Peoples;

/// <summary>What became of one instruction.</summary>
/// <param name="Done">Whether it was carried out.</param>
/// <param name="What">What came of it, or why it could not be done.</param>
/// <param name="War">The war it began, when it did.</param>
public sealed record Scheduled(string Id, InstructionKind Do, bool Done, string What, EntityId? War = null);

/// <summary>
/// Carries out a pack's schedule.
/// </summary>
/// <remarks>
/// <para>It runs after the facts of the year and gives way to them. Within its own list the peaceful
/// instructions go first, so a war asked for the year a truce runs out finds the truce gone.</para>
///
/// <para><b>Nothing here refuses a world.</b> The author asked what would happen if; an instruction
/// that found no way to happen is an answer, and <see cref="Report"/> gives it with its reason.</para>
/// </remarks>
internal sealed class Agenda
{
    /// <summary>The longest a tension takes to reach its level, in years.</summary>
    private const int LongestRamp = 10;

    /// <summary>What sworn allies think of each other at the very least while their pact is imposed.</summary>
    private const double PledgedWarmth = 0.10;

    private sealed class Item
    {
        public Item(AuthoredInstruction asked, int from, int to)
        {
            Asked = asked;
            From = from;
            To = to;
        }

        public AuthoredInstruction Asked { get; }

        public int From { get; }

        public int To { get; }

        /// <summary>The first year both realms stood, or none yet.</summary>
        public int? Since { get; set; }

        /// <summary>What each side thought of the other in that year.</summary>
        public double Mine { get; set; }

        public double Theirs { get; set; }

        public bool Done { get; set; }

        public string? Failure { get; set; }

        /// <summary>What came of it, when that is settled at once.</summary>
        public string? Result { get; set; }

        public EntityId War { get; set; } = EntityId.None;
    }

    private readonly HistoryLock _held;
    private readonly List<Item> _items = new();
    private readonly List<(EventKind Kind, EntityId Subject, int Year)> _deeds = new();

    public Agenda(HistoryLock held, WorldState world, IReadOnlyList<AuthoredInstruction> schedule)
    {
        _held = held;
        foreach (AuthoredInstruction asked in schedule)
        {
            _items.Add(new Item(
                asked,
                HistoryLock.YearOf(world.EndYear, asked.First),
                HistoryLock.YearOf(world.EndYear, asked.Last)));
        }
    }

    public bool IsEmpty => _items.Count == 0;

    // -----------------------------------------------------------------------
    // Asked by the systems
    // -----------------------------------------------------------------------

    /// <summary>Whether anything scheduled has already brought these two together.</summary>
    public bool Acquainted(EntityId one, EntityId two, int year) =>
        _items.Exists(item => item.Asked.With is not null && item.From <= year && IsBetween(item, one, two));

    /// <summary>Whether a truce or an alliance is imposed on these two this year.</summary>
    public bool Pledged(EntityId one, EntityId two, int year) =>
        _items.Exists(item => IsPeace(item) && Runs(item, year) && IsBetween(item, one, two));

    /// <summary>Whether these two are to be allies this year, whatever they think.</summary>
    public bool Allied(EntityId one, EntityId two, int year) =>
        _items.Exists(item => item.Asked.Do == InstructionKind.Alliance && item.Done
            && Runs(item, year) && IsBetween(item, one, two));

    /// <summary>What a war that comes of a running tension is over, when its author said.</summary>
    public CasusBelli? Over(EntityId one, EntityId two, int year) =>
        _items.Find(item => item.Asked.Do == InstructionKind.Tension && item.Asked.Over.HasValue
            && Runs(item, year) && IsBetween(item, one, two))?.Asked.Over;

    /// <summary>Whether a war is one the schedule began.</summary>
    public bool Began(War war) => _items.Exists(item => item.War == war.Id);

    /// <summary>Whether an event is an instruction being carried out.</summary>
    public bool WasAsked(EventKind kind, EntityId subject, int year) => _deeds.Contains((kind, subject, year));

    private static bool IsPeace(Item item) =>
        item.Asked.Do is InstructionKind.Truce or InstructionKind.Alliance;

    private static bool Runs(Item item, int year) => year >= item.From && year <= item.To;

    private bool IsBetween(Item item, EntityId one, EntityId two)
    {
        if (item.Asked.With is null) return false;

        EntityId a = _held.RealmOf(item.Asked.People);
        EntityId b = _held.RealmOf(item.Asked.With);
        return !a.IsNone && !b.IsNone && ((a == one && b == two) || (a == two && b == one));
    }

    // -----------------------------------------------------------------------
    // The year
    // -----------------------------------------------------------------------

    public void Open(WorldState world, int year)
    {
        foreach (Item item in _items)
        {
            if (item.Asked.Do != InstructionKind.War) Carry(world, item, year);
        }

        foreach (Item item in _items)
        {
            if (item.Asked.Do == InstructionKind.War) Carry(world, item, year);
        }
    }

    private void Carry(WorldState world, Item item, int year)
    {
        if (!Runs(item, year)) return;

        AuthoredInstruction asked = item.Asked;
        if (Standing(world, item, asked.People) is not { } realm) return;

        Civilization? other = null;
        if (asked.With is not null)
        {
            other = Standing(world, item, asked.With);
            if (other is null) return;
        }

        if (item.Since is null)
        {
            item.Since = year;
            if (other is not null)
            {
                item.Mine = Diplomacy.Relation(realm, other);
                item.Theirs = Diplomacy.Relation(other, realm);
            }
        }

        bool before = item.Done;
        switch (asked.Do)
        {
            case InstructionKind.Contact:
                item.Done = true;
                item.Result = Diplomacy.Proximity(world, realm, other!) is var gap && gap <= Diplomacy.ContactRange
                    ? "they were within reach of each other already"
                    : $"they lived {gap.ToString("F0", CultureInfo.InvariantCulture)} units apart";
                break;
            case InstructionKind.Tension: Strain(item, realm, other!, year); break;
            case InstructionKind.War: Attack(world, item, realm, other!, year); break;
            case InstructionKind.Truce: Pacify(world, item, realm, other!, year); break;
            case InstructionKind.Alliance: Ally(world, item, realm, other!, year); break;
            case InstructionKind.Opinion:
                Diplomacy.SetRelation(realm, other!, asked.Level!.Value);
                item.Done = true;
                item.Result = $"it was {Shown(item.Mine)} before";
                break;
            case InstructionKind.Values:
                realm.BaseValues = asked.Values!.Over(realm.BaseValues);
                item.Done = true;
                item.Result = "applied";
                break;
            case InstructionKind.RulerDies: Bury(world, item, realm, year); break;
        }

        if (item.Done) item.Failure = null;
        if (item.Done && !before && !string.IsNullOrWhiteSpace(asked.Text)) Tell(world, item, realm, other, year);
    }

    private Civilization? Standing(WorldState world, Item item, string people)
    {
        EntityId id = _held.RealmOf(people);
        if (!id.IsNone && world.Civilizations[id].IsActive) return world.Civilizations[id];

        if (!item.Done) item.Failure = $"'{people}' had no realm";
        return null;
    }

    private static void Tell(WorldState world, Item item, Civilization realm, Civilization? other, int year) =>
        world.Chronicle.Record(
            year,
            EventKind.HistoryWritten,
            realm.Id,
            obj: other?.Id ?? EntityId.None,
            location: item.War,
            data: Chronicle.Data(
                ("text", item.Asked.Text!),
                ("people", realm.Name),
                ("scheduled", item.Asked.Id)));

    /// <summary>
    /// Keeps two realms from thinking better of each other than the tension allows.
    /// </summary>
    /// <remarks>
    /// A lid that comes down over some years, not a push. The engine pulls every opinion back to where
    /// it belongs, so a push would end wherever the two forces met rather than at the level asked for,
    /// and a pair that already hated each other more than that would be made to hate each other less.
    /// </remarks>
    private static void Strain(Item item, Civilization realm, Civilization other, int year)
    {
        int since = item.Since!.Value;
        int ramp = Math.Clamp((item.To - since + 1) / 3, 1, LongestRamp);
        double share = Math.Min(1.0, (year - since + 1) / (double)ramp);

        Lower(realm, other, item.Mine);
        Lower(other, realm, item.Theirs);
        item.Done = true;

        void Lower(Civilization from, Civilization to, double opening)
        {
            double level = -item.Asked.Level!.Value;
            double lid = opening <= level ? level : DetMath.Lerp(opening, level, share);
            if (Diplomacy.Relation(from, to) > lid) Diplomacy.SetRelation(from, to, lid);
        }
    }

    // -----------------------------------------------------------------------
    // War and peace
    // -----------------------------------------------------------------------

    private void Attack(WorldState world, Item item, Civilization realm, Civilization enemy, int year)
    {
        if (item.Done) return;

        if (Principals(world, realm, enemy) is { } running)
        {
            item.War = running.Id;
            item.Done = true;
            if (running.StartYear < year) item.Result = $"they had been fighting since {running.StartYear}; ";
            return;
        }

        if (Barred(realm, enemy, year) is { } barred)
        {
            item.Failure = barred;
            return;
        }

        bool last = true;
        for (int later = year + 1; later <= item.To && last; later++)
        {
            last = Barred(realm, enemy, later) is not null;
        }

        if (!last && !Ripe(world, realm, enemy, year)) return;

        // One war at a time is the engine's rule. What was asked for comes before what was rolled,
        // and what is known before both.
        _held.EndWars(world, realm.Id, year, _held.IsFact);
        _held.EndWars(world, enemy.Id, year, _held.IsFact);
        foreach (War war in world.ActiveWars())
        {
            if (!war.Involves(realm.Id) && !war.Involves(enemy.Id)) continue;
            item.Failure = $"one side was fighting a written war, {war.Name}";
            return;
        }

        if (Diplomacy.Frontline(world, realm, enemy).Count == 0)
        {
            item.Failure = "the other side held no land";
            return;
        }

        HistoryLock.BreakAlliance(world, realm, enemy, year);
        Embitter(realm, enemy);
        Embitter(enemy, realm);
        item.War = DiplomacySystem.DeclareOn(
            world, realm, enemy, item.Asked.Over, year, Stream(world, item, year))!.Id;
        _deeds.Add((EventKind.WarDeclared, item.War, year));
        item.Done = true;
    }

    /// <summary>Whether the war would make sense now, so that a window is worth more than a date.</summary>
    private static bool Ripe(WorldState world, Civilization realm, Civilization enemy, int year) =>
        Diplomacy.Relation(realm, enemy) <= Diplomacy.HostilityThreshold
        && !realm.CurrentRulerId.IsNone
        && realm.Population >= DiplomacySystem.MinimumWarPopulation
        && !Diplomacy.TruceHolds(realm, enemy, year)
        && !world.ActiveWars().Any(war => war.Involves(realm.Id) || war.Involves(enemy.Id));

    /// <summary>What rules a war out this year, in plain words, or null.</summary>
    private string? Barred(Civilization realm, Civilization enemy, int year) =>
        _held.Bans(realm.Id, Prohibition.DeclareWar, year) || _held.Bans(enemy.Id, Prohibition.War, year)
            ? "a written fact allowed no war between them"
        : _held.Apart(realm.Id, enemy.Id, year) ? "a written fact keeps the two apart"
        : Pledged(realm.Id, enemy.Id, year) ? "a scheduled truce or alliance was still running"
        : null;

    private static void Embitter(Civilization from, Civilization to) =>
        Diplomacy.SetRelation(from, to, Math.Min(Diplomacy.Relation(from, to), Diplomacy.HostilityThreshold));

    private static War? Principals(WorldState world, Civilization one, Civilization two)
    {
        War? war = Diplomacy.WarBetween(world, one.Id, two.Id);
        return war is not null && HistoryLock.IsPair(war, one.Id, two.Id) ? war : null;
    }

    /// <summary>Ends a war between the two. Returns whether there is peace between them now.</summary>
    private bool Reconcile(WorldState world, Item item, Civilization realm, Civilization other, int year)
    {
        if (Principals(world, realm, other) is not { } war) return true;

        if (_held.IsFact(war))
        {
            item.Failure = $"a written war was still running, {war.Name}";
            return false;
        }

        HistoryLock.Settle(world, war, year);
        _deeds.Add((EventKind.WarEnded, war.Id, year));
        item.Result = $"it ended {war.Name}";
        return true;
    }

    private void Pacify(WorldState world, Item item, Civilization realm, Civilization other, int year)
    {
        if (!Reconcile(world, item, realm, other, year)) return;

        // Asked every year, because a treaty signed since may have promised less.
        if (!Diplomacy.TruceHolds(realm, other, item.To)) Diplomacy.SwearTruce(realm, other, item.To);
        item.Done = true;
        item.Result ??= "no war was running";
    }

    private void Ally(WorldState world, Item item, Civilization realm, Civilization other, int year)
    {
        if (!Reconcile(world, item, realm, other, year)) return;

        if (!Diplomacy.AreAllied(realm, other))
        {
            realm.Allies[other.Id] = year;
            other.Allies[realm.Id] = year;
            Warm(Diplomacy.AllianceThreshold);
            world.Chronicle.Record(year, EventKind.AllianceFormed, realm.Id, obj: other.Id);
            _deeds.Add((EventKind.AllianceFormed, realm.Id, year));
        }

        Warm(PledgedWarmth);
        item.Done = true;
        item.Result ??= "sworn";

        void Warm(double least)
        {
            if (Diplomacy.Relation(realm, other) < least) Diplomacy.SetRelation(realm, other, least);
            if (Diplomacy.Relation(other, realm) < least) Diplomacy.SetRelation(other, realm, least);
        }
    }

    private void Bury(WorldState world, Item item, Civilization realm, int year)
    {
        if (!world.Figures.Contains(realm.CurrentRulerId))
        {
            item.Failure = "nobody reigned";
            return;
        }

        Figure ruler = world.Figures[realm.CurrentRulerId];
        if (_held.Casting.Seated(world, realm, year) || _held.Casting.Spares(ruler.Id, year))
        {
            item.Failure = $"the written history keeps {ruler.FullName} alive";
            return;
        }

        Casting.Kill(world, ruler, year);
        _deeds.Add((EventKind.FigureDied, ruler.Id, year));
        item.Done = true;
        item.Result = $"{ruler.FullName}, aged {ruler.AgeIn(year)}";
    }

    private static IRng Stream(WorldState world, Item item, int year) =>
        world.Root.Fork("schedule:" + item.Asked.Id, year);

    // -----------------------------------------------------------------------
    // Afterwards
    // -----------------------------------------------------------------------

    public IReadOnlyList<Scheduled> Report(WorldState world)
    {
        var report = new List<Scheduled>();
        foreach (Item item in _items)
        {
            string what = !item.Done
                    ? item.To < world.StartYear
                        ? "dated before the first year of the run"
                        : item.Failure ?? "it did not happen"
                : item.Asked.Do switch
                {
                    InstructionKind.War => item.Result + Told(world, world.Wars[item.War]),
                    InstructionKind.Tension => Came(world, item),
                    _ => item.Result ?? "done",
                };
            report.Add(new Scheduled(
                item.Asked.Id, item.Asked.Do!.Value, item.Done, what, item.War.IsNone ? null : item.War));
        }

        return report;
    }

    private static string Told(WorldState world, War war) =>
        $"{war.Name}, from {war.StartYear} to {war.EndYear?.ToString(CultureInfo.InvariantCulture) ?? "the end"}, "
        + $"battles: {war.BattleIds.Count}, {Warfare.OutcomeLabel(war.Outcome)} "
        + $"({world.NameOf(war.AggressorId)} attacked)";

    private string Came(WorldState world, Item item)
    {
        var wars = new List<string>();
        foreach (War war in world.Wars)
        {
            if (Runs(item, war.StartYear) && IsBetween(item, war.AggressorId, war.DefenderId))
            {
                wars.Add(Told(world, war));
            }
        }

        string from = $"opinions were {Shown(item.Mine)} and {Shown(item.Theirs)} when it began; ";
        return from + (wars.Count == 0 ? "no war came of it" : string.Join("; ", wars));
    }

    private static string Shown(double opinion) => opinion.ToString("+0.00;-0.00;0.00", CultureInfo.InvariantCulture);
}
