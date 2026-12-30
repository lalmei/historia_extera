using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Events;
using HistoryEngine.World;

namespace HistoryEngine.Systems;

/// <summary>The turning points of an ordinary working life (#144). Runs only with <see cref="WorldFeatures.WorkingLives"/>.</summary>
/// <remarks>
/// <para>Each has a cause the world already recorded: a venture that ended, a fire or a sack, a holy place without a keeper.
/// Each leaves something that can still matter: a memory, a debt, a partner, a workshop to lose.</para>
/// <para>One life has at most <see cref="WorkingLives.MostTurns"/> of them, years apart, and most have none or one.
/// Paying or not paying a debt does not count, because it only ends what had begun.</para>
/// </remarks>
public sealed class WorkingLifeSystem : ISystem
{
    /// <summary>Years after which a debt is not going to be paid.</summary>
    private const int Patience = 12;

    public string Name => "working-lives";

    public Cadence Cadence => Cadence.Annual;

    public void Tick(WorldState world, Stamp now)
    {
        int year = now.Year;
        WorkingLifeState state = world.Features.WorkingLives ??= new WorkingLifeState();

        // Before anybody's turn, so that whoever is left can find another partner this year.
        foreach (WorkingLife life in state.Lives.Values)
        {
            if (!life.Partner.IsNone && !world.Figures[life.Partner].IsAlive) life.Partner = EntityId.None;
        }

        var harm = new DetMap<EntityId, (string To, double Share, EventKind Source)>();
        var taken = new DetMap<EntityId, bool>();
        Read(world, year, harm, taken);

        var towns = new DetMap<EntityId, List<Figure>>();
        foreach (Figure figure in world.Figures)
        {
            if (!WorkingLives.May(world, figure, year)) continue;
            EntityId home = world.ResidenceOf(figure);
            if (!world.Settlements.Contains(home) || !world.Settlements[home].IsActive) continue;
            if (!towns.TryGetValue(home, out List<Figure>? there)) towns[home] = there = new List<Figure>();
            there!.Add(figure);
        }

        foreach ((EntityId id, List<Figure> there) in towns)
        {
            Settlement town = world.Settlements[id];
            bool struck = harm.TryGetValue(id, out (string To, double Share, EventKind Source) blow);
            foreach (Figure figure in there)
            {
                IRng rng = world.Root.Fork(Name, figure.Id.ToDiscriminator()).Fork("year", year);
                WorkingLife life = state.Of(figure);
                if (!life.Owes.IsNone) Repay(world, figure, life, year, rng);
                if (!life.Desk.IsNone && (life.Desk != id || figure.Occupation != Occupation.Scribe || taken.ContainsKey(id)))
                {
                    if (life.Desk == id && taken.ContainsKey(id)) Tell(world, figure, EventKind.ClerkDismissed, year, id);
                    life.Desk = EntityId.None;
                }

                if (struck && Suffer(world, state, figure, life, town, blow, year, rng)) continue;
                if (!WorkingLives.Ready(life, year)) continue;
                switch (figure.Occupation)
                {
                    case Occupation.Merchant: Trade(world, state, figure, life, there, id, year, rng); break;
                    case Occupation.Guild: Work(world, figure, life, id, year, rng); break;
                    case Occupation.Farmer or Occupation.Shepherd: Settle(world, figure, life, id, year, rng); break;
                    case Occupation.Miner or Occupation.Fisher: Risk(world, state, figure, life, there, id, year, rng); break;
                    case Occupation.Scribe: Write(world, state, figure, life, there, town, year, rng); break;
                    case Occupation.Clergy: Keep(world, state, figure, life, id, year, rng); break;
                }
            }
        }
    }

    /// <summary>What this year did to each town. The chronicle is read from its end, so only this year is.</summary>
    private static void Read(
        WorldState world, int year, DetMap<EntityId, (string, double, EventKind)> harm, DetMap<EntityId, bool> taken)
    {
        IReadOnlyList<HistoryEvent> events = world.Chronicle.Events;
        for (int i = events.Count - 1; i >= 0 && events[i].Year == year; i--)
        {
            HistoryEvent entry = events[i];
            switch (entry.Kind)
            {
                case EventKind.TownBurned: harm[entry.Subject] = ("fire", 0.4, entry.Kind); break;
                case EventKind.SettlementSacked: harm[entry.Subject] = ("sack", 0.8, entry.Kind); break;
                case EventKind.DisasterStruck: harm[entry.Subject] = ("disaster", 0.5, entry.Kind); break;
                case EventKind.SettlementFamine: Lean(entry.Subject, "famine", entry.Kind); break;
                case EventKind.MurrainBegan: Lean(entry.Subject, "murrain", entry.Kind); break;
                case EventKind.SettlementOccupied: taken[entry.Subject] = true; break;
            }
        }

        // Fire and war are told before hunger when one year had both.
        void Lean(EntityId town, string to, EventKind source)
        {
            if (!harm.ContainsKey(town)) harm[town] = (to, 0.4, source);
        }
    }

    /// <summary>A fire, a sack or a disaster takes a workshop, or gives a scribe a book to save.</summary>
    private static bool Suffer(
        WorldState world, WorkingLifeState state, Figure figure, WorkingLife life, Settlement town,
        (string To, double Share, EventKind Source) blow, int year, IRng rng)
    {
        bool lean = blow.To is "famine" or "murrain";
        if (life.Shop == town.Id)
        {
            bool land = figure.Occupation is Occupation.Farmer or Occupation.Shepherd;

            // Hunger takes fields and flocks, not workshops, and a sickness of beasts takes no field.
            if (lean && (!land || (blow.To == "murrain" && figure.Occupation != Occupation.Shepherd))) return false;
            if (!rng.Chance(blow.Share)) return false;
            life.Shop = EntityId.None;
            if (life.Turns.Count < WorkingLives.MostTurns) life.Turns.Add(year);
            EventKind kind = land ? EventKind.HoldingLost : EventKind.WorkshopLost;
            Tell(world, figure, kind, year, town.Id, voice: land && figure.Occupation == Occupation.Shepherd ? "flock" : land ? null : blow.To);
            LifeStories.Remember(figure, MemoryKind.Hardship, year, kind, town.Id, town.Id, 0.62);
            return true;
        }

        if (lean || figure.Occupation is not (Occupation.Scribe or Occupation.Clergy) || !WorkingLives.Ready(life, year)) return false;
        if (!rng.Chance(figure.Occupation == Occupation.Scribe ? 0.5 : 0.2)) return false;

        // A real book: one that was in the town, and still is.
        List<Artifact> books = world.Artifacts.Where(one => one.IsExtant && one.TomeContents is not null && one.HolderId == town.Id
            && one.CreatedYear < year).ToList();
        if (books.Count == 0) return false;
        Artifact book = rng.Pick(books);
        Turn(world, figure, life, EventKind.BookSaved, year, town.Id, MemoryKind.Triumph, 0.6, book.Id, voice: blow.To);
        return true;
    }

    // ---- Merchants ----

    private static void Trade(
        WorldState world, WorkingLifeState state, Figure figure, WorkingLife life, List<Figure> there, EntityId home, int year, IRng rng)
    {
        FigureUndertaking? ended = figure.Undertakings.FindLast(one => one.Kind == UndertakingKind.TradeVenture && one.EndYear == year);
        FigureUndertaking? venture = ended
            ?? figure.Undertakings.FindLast(one => one.Kind == UndertakingKind.TradeVenture && one.State == UndertakingState.Active);

        if (ended?.State == UndertakingState.Succeeded && !life.Rich && rng.Chance(life.Partner.IsNone ? 0.12 : 0.20))
        {
            life.Rich = true;
            Turn(world, figure, life, EventKind.FortuneMade, year, ended.DestinationId, MemoryKind.Triumph, 0.7, ended.DestinationId);
            return;
        }

        bool robbed = venture is not null && venture.Steps.Any(one => one.Year == year && one.SourceKind == EventKind.JourneyWaylaid);
        bool failed = ended?.State is UndertakingState.Failed or UndertakingState.Abandoned;
        if ((robbed || failed) && !life.Ruined && rng.Chance(0.5))
        {
            // A partner bears half of it, so it seldom comes to ruin.
            if (!life.Partner.IsNone && rng.Chance(0.6)) return;
            life.Ruined = true;
            life.Rich = false;
            Figure? lender = !life.Owes.IsNone ? null
                : Other(there, figure, one => one.Occupation == Occupation.Merchant && one.Id != life.Partner && !Kin(figure, one)
                    && state.Of(one).Owes.IsNone && !state.Of(one).Ruined);
            if (lender is not null) (life.Owes, life.OwedSince) = (lender.Id, year);
            Turn(
                world, figure, life, EventKind.FortuneLost, year, venture!.DestinationId, MemoryKind.Defeat, 0.62, venture.DestinationId,
                lender, robbed ? "road" : null);
            return;
        }

        if (!life.Partner.IsNone || !rng.Chance(0.05)) return;
        Figure? partner = Other(there, figure, one => one.Occupation == Occupation.Merchant && !Kin(figure, one)
            && state.Of(one).Partner.IsNone && WorkingLives.Ready(state.Of(one), year) && state.Of(one).Owes != figure.Id && life.Owes != one.Id
            && LifeStories.BondTo(figure, one.Id)?.Kinds.HasFlag(BondKind.Rival) != true);
        if (partner is null) return;

        WorkingLife theirs = state.Of(partner);
        (life.Partner, theirs.Partner) = (partner.Id, figure.Id);
        theirs.Turns.Add(year);
        life.Turns.Add(year);
        Tell(world, figure, EventKind.PartnersMade, year, home, partner.Id);
        LifeStories.AddFavour(figure, partner, year, EventKind.PartnersMade, home);
        LifeStories.AddFavour(partner, figure, year, EventKind.PartnersMade, home);
    }

    private static void Repay(WorldState world, Figure figure, WorkingLife life, int year, IRng rng)
    {
        Figure lender = world.Figures[life.Owes];
        int since = year - life.OwedSince;
        if (!lender.IsAlive)
        {
            life.Owes = EntityId.None;
            return;
        }

        if (since < 2) return;
        bool earned = figure.Undertakings.Exists(one =>
            one.Kind == UndertakingKind.TradeVenture && one.EndYear == year && one.State == UndertakingState.Succeeded);
        EntityId home = world.ResidenceOf(figure);
        if (earned || rng.Chance(0.10))
        {
            life.Owes = EntityId.None;
            life.Ruined = false;
            Tell(world, figure, EventKind.DebtPaid, year, home, lender.Id, years: since);
            LifeStories.AddFavour(lender, figure, year, EventKind.DebtPaid, home);
        }
        else if (since >= Patience)
        {
            life.Owes = EntityId.None;
            Tell(world, figure, EventKind.DebtUnpaid, year, home, lender.Id, years: since);
            LifeStories.AddRivalry(lender, figure, year, EventKind.DebtUnpaid, home);
        }
    }

    // ---- The others ----

    private static void Work(WorldState world, Figure figure, WorkingLife life, EntityId home, int year, IRng rng)
    {
        if (!life.Shop.IsNone && life.Shop != home) life.Shop = EntityId.None;
        if (!life.Shop.IsNone || figure.Grade < Grades.Top || !rng.Chance(0.3)) return;
        life.Shop = home;
        Turn(world, figure, life, EventKind.WorkshopOpened, year, home, MemoryKind.Triumph, 0.5);
    }

    /// <summary>Somebody grown takes over fields or beasts of their own.</summary>
    private static void Settle(WorldState world, Figure figure, WorkingLife life, EntityId home, int year, IRng rng)
    {
        if (!life.Shop.IsNone && life.Shop != home) life.Shop = EntityId.None;
        if (!life.Shop.IsNone || figure.AgeIn(year) < 24 || !rng.Chance(0.06)) return;
        life.Shop = home;
        Turn(
            world, figure, life, EventKind.HoldingGained, year, home, MemoryKind.Triumph, 0.45,
            voice: figure.Occupation == Occupation.Shepherd ? "flock" : null);
    }

    private static void Risk(
        WorldState world, WorkingLifeState state, Figure figure, WorkingLife life, List<Figure> there, EntityId home, int year, IRng rng)
    {
        if (!rng.Chance(0.02)) return;
        Figure? rescuer = Other(there, figure, one => one.Occupation == figure.Occupation);
        Turn(
            world, figure, life, EventKind.AccidentSurvived, year, home, MemoryKind.Hardship, 0.6, saviour: rescuer,
            voice: figure.Occupation == Occupation.Fisher ? "sea" : null);
        LifeStories.Injure(
            world, figure, home, EventKind.AccidentSurvived, home, year, rng.Fork("wound"), record: false, cause: InjuryCause.Calamity);
        if (rescuer is null) return;
        LifeStories.AddFavour(rescuer, figure, year, EventKind.AccidentSurvived, home);
        WorkingLife theirs = state.Of(rescuer);
        if (WorkingLives.Ready(theirs, year)) theirs.Turns.Add(year);
    }

    private static void Write(
        WorldState world, WorkingLifeState state, Figure figure, WorkingLife life, List<Figure> there, Settlement town, int year, IRng rng)
    {
        if (!life.Desk.IsNone || town.Tier < SettlementTier.Village || !rng.Chance(0.05)) return;
        if (there.Count(one => state.Of(one).Desk == town.Id) >= (town.IsCapital ? 2 : 1)) return;
        life.Desk = town.Id;
        Turn(world, figure, life, EventKind.ClerkNamed, year, town.Id, MemoryKind.Gratitude, 0.4);
    }

    private static void Keep(
        WorldState world, WorkingLifeState state, Figure figure, WorkingLife life, EntityId home, int year, IRng rng)
    {
        if (!life.Keeps.IsNone || figure.ReligionId.IsNone || figure.AgeIn(year) < 25 || !rng.Chance(0.2)) return;
        HolySite? place = world.HolySites.FirstOrDefault(one => one.SettlementId == home && one.ReligionId == figure.ReligionId
            && !state.Lives.Any(other => other.Value.Keeps == one.Id && world.Figures[other.Key].IsAlive));
        if (place is null) return;
        life.Keeps = place.Id;
        Turn(world, figure, life, EventKind.HolyPlaceKept, year, home, MemoryKind.Gratitude, 0.4, place.Id);
    }

    // ---- Telling ----

    private static bool Kin(Figure one, Figure other) =>
        LifeStories.BondTo(one, other.Id) is { } bond && (bond.Kinds & (BondKind.Kin | BondKind.Spouse)) != 0;

    /// <summary>The person of the town who suits, a friend before a stranger.</summary>
    private static Figure? Other(List<Figure> there, Figure figure, Func<Figure, bool> suits)
    {
        Figure? found = null;
        double best = double.NegativeInfinity;
        foreach (Figure one in there)
        {
            if (one.Id == figure.Id || !suits(one)) continue;
            double trust = LifeStories.BondTo(figure, one.Id)?.Trust ?? 0.0;
            if (trust > best) (found, best) = (one, trust);
        }

        return found;
    }

    private static void Turn(
        WorldState world, Figure figure, WorkingLife life, EventKind kind, int year, EntityId place, MemoryKind memory, double weight,
        EntityId obj = default, Figure? saviour = null, string? voice = null)
    {
        life.Turns.Add(year);
        Tell(world, figure, kind, year, place, obj, saviour, voice);
        LifeStories.Remember(figure, memory, year, kind, obj.IsNone ? place : obj, place, weight);
    }

    private static void Tell(
        WorldState world, Figure figure, EventKind kind, int year, EntityId place, EntityId obj = default, Figure? other = null,
        string? voice = null, int years = 0)
    {
        var data = new DetMap<string, string>();
        if (voice is not null) data[Narration.VoiceDataKey] = voice;
        if (years > 0) data["years"] = Chronicle.Years(years);
        world.Chronicle.Record(
            year, kind, figure.Id, obj, place, other is null ? null : new[] { other.Id }, data.Count == 0 ? null : data,
            Significance.Routine);
    }
}
