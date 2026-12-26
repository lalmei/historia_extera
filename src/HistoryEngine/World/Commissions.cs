using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Events;

namespace HistoryEngine.World;

/// <summary>The books and objects somebody has begun and not finished, counted by town.</summary>
/// <remarks>
/// Work in hand holds a place in the town's treasury or its library. Counting only what is
/// finished would let a town open six works with room for one, and pass its limit as they end.
/// </remarks>
public sealed class OpenWorks
{
    private readonly Dictionary<EntityId, (int Books, int Objects)> _towns = new();

    public static OpenWorks Count(WorldState world)
    {
        var open = new OpenWorks();
        foreach (Figure figure in world.Figures)
        {
            if (figure.IsAlive && Undertakings.Current(figure) is { } work) open.Add(work);
        }

        return open;
    }

    public (int Books, int Objects) At(EntityId town) => _towns.GetValueOrDefault(town);

    /// <summary>What a town keeps, together with what is being made there to be kept.</summary>
    /// <remarks>
    /// A copy takes the same room on a shelf as an original. Counting originals alone let a town held to
    /// twelve books keep twenty (#241).
    /// </remarks>
    public (int Books, int Objects) Promised(WorldState world, EntityId town)
    {
        (int openBooks, int openObjects) = At(town);
        return (
            Shelves.Of(world, town).Count + openBooks,
            Treasures.HoldingsOf(world, town).Objects + openObjects);
    }

    internal void Add(FigureUndertaking work)
    {
        (int books, int objects) = At(work.DestinationId);
        if (work.Kind == UndertakingKind.Composition) books++;
        else if (work.Kind == UndertakingKind.Commission) objects++;
        else return;

        _towns[work.DestinationId] = (books, objects);
    }
}

/// <summary>
/// Works that begin with a person: somebody has a reason to want one, and somebody spends years on it.
/// </summary>
/// <remarks>
/// <para><b>The town's own roll starts from the wrong end for a life.</b> It decides that a jewel is
/// made and then looks for a hand to have made it, so across the five-seed panel every named maker
/// was a person raised for the occasion, and no craftsman the chronicle was already following ever
/// made anything (#144). That roll stays, for the work of people nobody wrote down. This starts from
/// the recorded person instead.</para>
///
/// <para><b>Nothing is begun without a reason the record holds.</b> The event it comes from is kept as the goal's
/// motive, so a reader can follow a book back to the friendship it was written for.</para>
///
/// <para><b>Everything rolls on forks of the person.</b> Who else was visited this year, and in what
/// order, cannot change whether this one began or finished.</para>
/// </remarks>
public static class Commissions
{
    /// <summary>Years between two works of the same person.</summary>
    /// <remarks>
    /// What a person is remembered for is a few things. Without a rest the same long-lived hand takes
    /// every order its town can pay for.
    /// </remarks>
    public const int RestYears = 10;

    /// <summary>Yearly chance that a year at the work takes it one stage further.</summary>
    private const double ProgressChance = 0.70;

    /// <summary>Yearly chance that a scribe in a town begins a book of their own.</summary>
    private const double CompositionChance = 0.003;

    /// <summary>Yearly chance that a master in a town is asked for a work.</summary>
    private const double OrderChance = 0.020;

    /// <summary>Chance that whoever comes after a dead sponsor still wants the thing.</summary>
    private const double KeptChance = 0.60;

    /// <summary>Chance that an apprentice who watched a work finished takes its maker for a master.</summary>
    private const double TaughtChance = 0.50;

    /// <summary>Chance that a company refuses the piece it asked for.</summary>
    /// <remarks>
    /// Low, because the company had already said yes to the person. Some do not live to finish and
    /// some move away, and all of them together must leave the trades nearly as many masters as the
    /// admission alone gave: fewer than one in five may be lost to this step.
    /// </remarks>
    private const double RefusalChance = 0.06;

    /// <summary>Years a company waits for a piece beyond what a paying sponsor would.</summary>
    private const int CompanyPatience = 3;

    /// <summary>How long an officer's battle is still a reason for new arms.</summary>
    private const int BattleMemoryYears = 20;

    /// <summary>How long a marriage is still a reason for a gift.</summary>
    private const int MarriageMemoryYears = 5;

    /// <summary>Years a maker must have on somebody to be their mentor.</summary>
    private const int MentorGap = 8;

    /// <summary>Of the books begun where the realm has lost a treasure, the share about one.</summary>
    private const double LostTreasureShare = 0.50;

    /// <summary>How long a lost treasure is still something a scribe hears spoken of.</summary>
    private const int TreasureMemoryYears = 100;

    /// <summary>
    /// Carries every work in hand one year on, and returns what is still open afterwards.
    /// </summary>
    /// <remarks>
    /// Called before anything is begun or rolled for this year, so a place freed by a finished work
    /// is counted as the finished thing and not twice. Deadlines are not asked here: they end with
    /// every other goal's, in <see cref="Undertakings.Tick"/>.
    /// </remarks>
    public static OpenWorks Advance(WorldState world, int year)
    {
        foreach (Figure figure in world.Figures)
        {
            if (!figure.IsAlive) continue;
            if (Undertakings.Current(figure) is not { } work) continue;
            if (!Undertakings.IsWork(work.Kind) || work.StartYear >= year) continue;

            Continue(world, figure, work, year);
        }

        return OpenWorks.Count(world);
    }

    private static void Continue(WorldState world, Figure figure, FigureUndertaking work, int year)
    {
        Settlement town = world.Settlements[work.DestinationId];

        // The town before the move: people leave an abandoned town, and the town is the reason.
        if (!StillKept(world, figure, work, town))
        {
            Undertakings.Fail(world, figure, work, year, "the town could no longer keep such work");
            return;
        }

        if (world.ResidenceOf(figure) != town.Id)
        {
            Undertakings.Fail(world, figure, work, year, "its maker had moved away");
            return;
        }

        if (work.Kind == UndertakingKind.Commission && !StillWanted(world, figure, work, year)) return;

        // A year in bed or on the road is a year not spent at the bench.
        if (LifeStories.Fitness(figure, year) <= 0.0 || figure.IsAwayAt(world.Now)) return;

        IRng attempt = world.Root
            .Fork("undertaking", figure.Id.ToDiscriminator())
            .Fork("goal", work.Id)
            .Fork("year", year);
        if (!attempt.Chance(ProgressChance)) return;

        work.LastProgressYear = year;
        work.Progress++;
        if (work.Progress < work.RequiredProgress)
        {
            Undertakings.AddStep(
                world,
                work,
                new UndertakingStep(
                    year, EventKind.UndertakingStarted, town.Id, work.TargetId, "a year of work done"));
            return;
        }

        if (work.Kind == UndertakingKind.Masterpiece)
        {
            Judge(world, figure, work, town, year);
            return;
        }

        Finish(world, figure, work, town, year);
    }

    /// <summary>Whether the town is still a place such a work could have been begun in.</summary>
    /// <remarks>
    /// A masterpiece asks only that the town stands. A village smith is admitted by the smiths of a
    /// village, and nothing it makes for them is kept in a treasury.
    /// </remarks>
    private static bool StillKept(
        WorldState world, Figure figure, FigureUndertaking work, Settlement town) =>
        town.IsActive
        && (work.Kind == UndertakingKind.Masterpiece || town.Tier >= SettlementTier.Town)
        && (work.Kind != UndertakingKind.Commission || Crafts.Supports(world, town, figure.Craft));

    /// <summary>
    /// Whether somebody alive is still waiting for the work, passing the order to an heir if need be.
    /// </summary>
    /// <remarks>
    /// One roll per sponsor who dies, so an heir who keeps the order has decided. The maker cannot
    /// inherit their own order: nobody would be left to pay for it.
    /// </remarks>
    private static bool StillWanted(
        WorldState world, Figure maker, FigureUndertaking work, int year)
    {
        Figure sponsor = world.Figures[work.SponsorId];
        if (sponsor.IsAlive) return true;

        EntityId heir = Treasures.HeirTo(world, sponsor, year);
        bool kept = !heir.IsNone && heir != maker.Id;
        string cause = "whoever ordered it died and left nobody to take it";
        if (kept)
        {
            kept = world.Root
                .Fork("commission-heir", maker.Id.ToDiscriminator())
                .Fork("goal", work.Id)
                .Fork("sponsor", sponsor.Id.ToDiscriminator())
                .Chance(KeptChance);
            cause = "whoever ordered it died and the heir would not pay";
        }

        if (!kept)
        {
            Undertakings.Fail(world, maker, work, year, cause);
            LifeStories.Remember(
                maker,
                MemoryKind.Humiliation,
                year,
                EventKind.UndertakingFailed,
                sponsor.Id,
                work.DestinationId,
                0.50);
            return false;
        }

        work.SponsorId = heir;
        Undertakings.AddStep(
            world,
            work,
            new UndertakingStep(
                year, EventKind.FigureDied, work.DestinationId, heir, "the heir kept the order"));
        return true;
    }

    private static void Finish(
        WorldState world, Figure figure, FigureUndertaking work, Settlement town, int year)
    {
        Artifact made = work.Kind == UndertakingKind.Commission
            ? Deliver(world, figure, work, town, year)
            : Write(world, figure, work, town, year);
        work.ProductId = made.Id;

        Undertakings.AddStep(
            world,
            work,
            new UndertakingStep(
                year, EventKind.ArtifactCreated, town.Id, made.Id, "the work was finished"));
        Undertakings.Complete(world, figure, work, year);

        LifeStories.Remember(
            figure, MemoryKind.Triumph, year, EventKind.UndertakingCompleted, made.Id, town.Id, 0.60);
        if (work.Kind == UndertakingKind.Commission) Settle(world, figure, work, town, year);
    }

    // -----------------------------------------------------------------------
    // Masterpieces
    // -----------------------------------------------------------------------

    /// <summary>Sets a journeyman the company has accepted to the piece it will judge.</summary>
    /// <remarks>
    /// It makes no object the record keeps. Nearly every recorded master makes one, and a world with
    /// one famous thing for each of them would have no famous things. What it rests on is the
    /// journeyman being made free of the trade, which is the last thing the record said of his work.
    /// </remarks>
    public static void BeginMasterpiece(
        WorldState world, Figure journeyman, Settlement town, int year)
    {
        int years = Turn(world, "masterpiece", journeyman, year).NextInt(1, 4);
        Undertakings.Start(
            world,
            journeyman,
            UndertakingKind.Masterpiece,
            year,
            "a masterpiece for the company",
            EntityId.None,
            town.Id,
            EntityId.None,
            years,
            MemoryKind.Ambition,
            journeyman.Id,
            EventKind.CraftAdvanced,
            year + Allowed(years) + CompanyPatience);
    }

    /// <summary>The company looks at the finished piece, and admits its maker or does not.</summary>
    private static void Judge(
        WorldState world, Figure figure, FigureUndertaking work, Settlement town, int year)
    {
        if (world.Root
            .Fork("masterpiece-judged", figure.Id.ToDiscriminator())
            .Fork("goal", work.Id)
            .Chance(RefusalChance))
        {
            Undertakings.Fail(world, figure, work, year, "the company would not accept it");
            LifeStories.Remember(
                figure,
                MemoryKind.Humiliation,
                year,
                EventKind.UndertakingFailed,
                town.Id,
                town.Id,
                0.50);
            return;
        }

        // The admission is the line the chronicle has always had for this, so the goal ends without
        // a second one saying the same thing.
        Grades.Raise(
            world, figure, Grades.Top, Grades.AdmissionClaim(figure.Craft, town.Name), year);
        Undertakings.AddStep(
            world,
            work,
            new UndertakingStep(
                year, EventKind.CraftAdvanced, town.Id, figure.Id, "admitted by the company"));
        Undertakings.Complete(world, figure, work, year, record: false);
        LifeStories.Remember(
            figure, MemoryKind.Triumph, year, EventKind.CraftAdvanced, town.Id, town.Id, 0.55);
    }

    // -----------------------------------------------------------------------
    // Objects
    // -----------------------------------------------------------------------

    /// <summary>Who wants a thing made, what, and the event that gave them the reason.</summary>
    private readonly record struct Request(
        Figure Sponsor,
        ArtifactKind Kind,
        string Objective,
        MemoryKind Motive,
        EventKind Source,
        EntityId Cause);

    /// <summary>Lets the recorded masters of the world's towns be asked for a work.</summary>
    /// <remarks>
    /// A master and not a journeyman, for the reason <see cref="Makers"/> gives: whoever orders a
    /// thing orders it from the shop, and the shop is the master's.
    /// </remarks>
    public static void Order(WorldState world, int year, OpenWorks open)
    {
        foreach (Figure maker in world.Figures)
        {
            if (!maker.IsAlive || maker.Occupation != Occupation.Guild) continue;
            if (maker.Grade < Grades.Top || maker.AgeIn(year) < Succession.MajorityAge) continue;

            IRng rng = Turn(world, "commission", maker, year);
            if (!rng.Chance(OrderChance)) continue;
            if (Bench(world, maker, year) is not { } town) continue;
            if (!Crafts.Supports(world, town, maker.Craft)) continue;
            if (open.Promised(world, town.Id).Objects >= Treasures.TreasuryLimit) continue;
            if (RequestOf(world, maker, town, year, rng.Fork("sponsor")) is not { } request) continue;

            int years = rng.Fork("years").NextInt(1, 5);
            FigureUndertaking work = Undertakings.Start(
                world,
                maker,
                UndertakingKind.Commission,
                year,
                request.Objective,
                request.Sponsor.Id,
                town.Id,
                EntityId.None,
                years,
                request.Motive,
                request.Cause,
                request.Source,
                year + Allowed(years),
                sponsor: request.Sponsor.Id,
                making: request.Kind);
            open.Add(work);
        }
    }

    /// <summary>
    /// The best reason anybody has to come to this master, or none.
    /// </summary>
    /// <remarks>
    /// In a fixed order, the rarer reason first: a crown is asked for by one person in a realm and
    /// a thing for an officeholder by anybody. Within a reason the sponsor is drawn, because the
    /// lowest id is the oldest and would order everything a town ever made.
    /// </remarks>
    private static Request? RequestOf(
        WorldState world, Figure maker, Settlement town, int year, IRng rng)
    {
        List<ArtifactKind> kinds = KindsOf(maker.Craft);
        if (kinds.Count == 0) return null;

        Civilization realm = world.Civilizations[town.CivilizationId];
        if (kinds.Contains(ArtifactKind.Regalia) && town.IsCapital
            && world.Figures.Contains(realm.CurrentRulerId))
        {
            Figure ruler = world.Figures[realm.CurrentRulerId];
            if (Free(ruler) && !HasRegalia(world, ruler.Id))
            {
                return new Request(
                    ruler,
                    ArtifactKind.Regalia,
                    "regalia for the ruler",
                    MemoryKind.Ambition,
                    EventKind.RulerCrowned,
                    ruler.Id);
            }
        }

        kinds.Remove(ArtifactKind.Regalia);

        var asking = new List<Request>();
        if (kinds.Contains(ArtifactKind.Weapon) || kinds.Contains(ArtifactKind.Armor))
        {
            ArtifactKind arms = rng.Fork("kind").Pick(kinds);
            foreach (Figure officer in world.Figures)
            {
                if (officer.CivilizationId != realm.Id || officer.Id == realm.CurrentRulerId) continue;
                if (!Free(officer)) continue;
                if (officer.Rank < MilitaryRank.Captain && OfficeOf(officer) is null) continue;
                if (LastBattle(officer, year) is not { } fought) continue;

                asking.Add(new Request(
                    officer,
                    arms,
                    Named(arms) + " for an officer of the realm",
                    fought.Triumphant == true ? MemoryKind.Triumph : MemoryKind.Defeat,
                    LifeStories.RecordOf(world.Battles[fought.BattleId]),
                    fought.BattleId));
            }
        }
        else if (kinds.Contains(ArtifactKind.Idol) && !town.ReligionId.IsNone)
        {
            foreach (Figure cleric in world.Figures)
            {
                if (cleric.ReligionId != town.ReligionId || cleric.Occupation != Occupation.Clergy) continue;
                if (!Free(cleric) || world.ResidenceOf(cleric) != town.Id) continue;

                asking.Add(new Request(
                    cleric,
                    ArtifactKind.Idol,
                    "an idol for a cleric of the town",
                    MemoryKind.Ambition,
                    cleric.Holds(OfficeKind.HighPriest)
                        ? EventKind.OfficeGranted
                        : EventKind.OccupationTaken,
                    cleric.Id));
            }
        }
        else if (kinds.Contains(ArtifactKind.Jewel) || kinds.Contains(ArtifactKind.Clothing))
        {
            ArtifactKind gift = kinds[0];
            foreach (Figure wed in world.Figures)
            {
                if (!Free(wed) || wed.CivilizationId != realm.Id) continue;
                if (world.ResidenceOf(wed) != town.Id && OfficeOf(wed) is null) continue;
                if (LastWedding(wed, year) is not { } wedding) continue;

                asking.Add(new Request(
                    wed,
                    gift,
                    Named(gift) + " for a marriage",
                    MemoryKind.Marriage,
                    EventKind.FigureMarried,
                    wedding.AboutId));
            }
        }

        if (asking.Count == 0)
        {
            ArtifactKind any = rng.Fork("kind").Pick(kinds);
            foreach (Figure holder in world.Figures)
            {
                if (!Free(holder) || OfficeOf(holder) is null) continue;
                if (world.ResidenceOf(holder) != town.Id) continue;

                asking.Add(new Request(
                    holder,
                    any,
                    Named(any) + " for an officeholder of the town",
                    MemoryKind.Ambition,
                    EventKind.OfficeGranted,
                    holder.Id));
            }
        }

        return asking.Count == 0 ? null : rng.Fork("who").Pick(asking);

        bool Free(Figure figure) =>
            figure.IsAlive
            && figure.Id != maker.Id
            && figure.AgeIn(year) >= Succession.MajorityAge
            && !Waiting(world, figure.Id);
    }

    /// <summary>What a master of this trade can be asked for, in the order the kinds are declared.</summary>
    /// <remarks>
    /// Read off <see cref="Makers.CraftsFor"/>, so who can sign a thing and who can be asked for
    /// one are the same people.
    /// </remarks>
    private static List<ArtifactKind> KindsOf(Craft craft)
    {
        var kinds = new List<ArtifactKind>(2);
        foreach (ArtifactKind kind in Enum.GetValues<ArtifactKind>())
        {
            if (Array.IndexOf(Makers.CraftsFor(kind), craft) >= 0) kinds.Add(kind);
        }

        return kinds;
    }

    private static string Named(ArtifactKind kind) => kind switch
    {
        ArtifactKind.Weapon => "a weapon",
        ArtifactKind.Armor => "armour",
        ArtifactKind.Idol => "an idol",
        ArtifactKind.Jewel => "a jewel",
        ArtifactKind.Clothing => "a garment",
        _ => throw new InvalidOperationException($"Nobody is asked for {kind} by that name."),
    };

    /// <summary>An office somebody was given and still holds.</summary>
    /// <remarks>
    /// A crown is not one, nor is a regency or a consort's place: those come with a person rather
    /// than by a grant, and the grant is the reason this work is recorded under.
    /// </remarks>
    private static OfficeHolding? OfficeOf(Figure figure)
    {
        foreach (OfficeHolding held in figure.Offices)
        {
            if (held.ToYear is not null) continue;
            if (held.Kind is OfficeKind.Ruler or OfficeKind.Regent or OfficeKind.Consort) continue;
            return held;
        }

        return null;
    }

    private static CampaignMemory? LastBattle(Figure figure, int year)
    {
        CampaignMemory? last = null;
        foreach (CampaignMemory campaign in figure.Campaigns)
        {
            if (campaign.BattleId.IsNone || year - campaign.Year > BattleMemoryYears) continue;
            if (campaign.Role is not (CampaignRole.Commanded or CampaignRole.Fought)) continue;
            if (last is null || campaign.Year >= last.Year) last = campaign;
        }

        return last;
    }

    private static SalientMemory? LastWedding(Figure figure, int year)
    {
        SalientMemory? last = null;
        foreach (SalientMemory memory in figure.Memories)
        {
            if (memory.Kind != MemoryKind.Marriage || memory.SourceKind != EventKind.FigureMarried) continue;
            if (year - memory.Year > MarriageMemoryYears) continue;
            if (last is null || memory.Year >= last.Year) last = memory;
        }

        return last;
    }

    /// <summary>Whether somebody already has a work on order: one at a time, as for its maker.</summary>
    private static bool Waiting(WorldState world, EntityId sponsor)
    {
        foreach (Figure figure in world.Figures)
        {
            if (figure.IsAlive
                && Undertakings.Current(figure) is { Kind: UndertakingKind.Commission } work
                && work.SponsorId == sponsor)
            {
                return true;
            }
        }

        return false;
    }

    private static bool HasRegalia(WorldState world, EntityId ruler)
    {
        foreach (Artifact artifact in world.Artifacts)
        {
            if (artifact.Kind == ArtifactKind.Regalia && artifact.OwnerId == ruler) return true;
        }

        return false;
    }

    /// <summary>The finished object, owned by whoever was waiting for it.</summary>
    private static Artifact Deliver(
        WorldState world, Figure maker, FigureUndertaking work, Settlement town, int year)
    {
        ArtifactKind kind = work.Making
            ?? throw new InvalidOperationException("A commission names what is being made.");

        return Treasures.Create(
            world,
            town,
            kind,
            maker.Id,
            kind == ArtifactKind.Idol ? town.ReligionId : EntityId.None,
            year,
            work.SponsorId,
            patronId: work.SponsorId);
    }

    /// <summary>What a delivered work leaves between its maker, its owner and whoever watched.</summary>
    private static void Settle(
        WorldState world, Figure maker, FigureUndertaking work, Settlement town, int year)
    {
        Figure sponsor = world.Figures[work.SponsorId];
        LifeStories.Remember(
            sponsor,
            MemoryKind.Gratitude,
            year,
            EventKind.UndertakingCompleted,
            maker.Id,
            town.Id,
            0.45);
        LifeStories.AddPatronage(
            sponsor,
            maker,
            year,
            town.Id,
            EventKind.UndertakingCompleted,
            BondCause.Undertaking);

        foreach (Figure apprentice in world.Figures)
        {
            if (!apprentice.IsAlive || apprentice.Craft != maker.Craft) continue;
            if (apprentice.Grade != CraftGrade.Apprentice) continue;
            if (world.ResidenceOf(apprentice) != town.Id) continue;
            if (apprentice.BirthYear - maker.BirthYear < MentorGap) continue;
            if (apprentice.Bonds.Exists(bond => (bond.Kinds & BondKind.Apprentice) != 0)) continue;

            // The first in id order is the one who may, whichever way it falls: the work is a single
            // occasion, and trying each in turn would make a full shop certain to yield one.
            if (world.Root
                .Fork("commission-taught", maker.Id.ToDiscriminator())
                .Fork("goal", work.Id)
                .Chance(TaughtChance))
            {
                LifeStories.AddMentorship(
                    maker,
                    apprentice,
                    year,
                    CareerFamily.TradeCraft,
                    town.Id,
                    EventKind.UndertakingCompleted);
            }

            return;
        }
    }

    // -----------------------------------------------------------------------
    // Books
    // -----------------------------------------------------------------------

    /// <summary>What a scribe means to write about, and the event that ties them to it.</summary>
    private readonly record struct Subject(
        EntityId Id, string Objective, MemoryKind Motive, EventKind Source, EntityId Cause);

    /// <summary>Lets the scribes of the world's towns begin a book of their own.</summary>
    public static void Compose(WorldState world, int year, OpenWorks open)
    {
        foreach (Figure scribe in world.Figures)
        {
            if (!scribe.IsAlive || scribe.Occupation != Occupation.Scribe) continue;
            if (scribe.AgeIn(year) < Succession.MajorityAge) continue;

            IRng rng = Turn(world, "composition", scribe, year);
            if (!rng.Chance(CompositionChance)) continue;
            if (Bench(world, scribe, year) is not { } town) continue;
            if (open.Promised(world, town.Id).Books >= Shelves.Limit(HousesOfLetters.At(world, town.Id))) continue;
            if ((LongDead(world, town, year, rng) ?? SubjectFor(world, scribe, town, year, rng))
                is not { } subject)
            {
                continue;
            }


            int years = rng.Fork("years").NextInt(2, 7);
            FigureUndertaking work = Undertakings.Start(
                world,
                scribe,
                UndertakingKind.Composition,
                year,
                subject.Objective,
                subject.Id,
                town.Id,
                EntityId.None,
                years,
                subject.Motive,
                subject.Cause,
                subject.Source,
                year + Allowed(years));
            open.Add(work);
        }
    }

    /// <summary>Lets an old officer or an old master who can write set down what they know (#240).</summary>
    public static void Teach(WorldState world, int year, OpenWorks open)
    {
        foreach (Figure figure in world.Figures)
        {
            if (!figure.IsAlive || figure.Occupation is not (Occupation.Soldiery or Occupation.Guild)) continue;
            if (Bench(world, figure, year) is not { } town) continue;
            if (Manuals.PlanFor(world, figure, town, year) is not { } plan) continue;
            if (open.Promised(world, town.Id).Books >= Shelves.Limit(HousesOfLetters.At(world, town.Id))) continue;

            int years = Turn(world, "manual", figure, year).Fork("years").NextInt(2, 7);
            open.Add(Undertakings.Start(
                world,
                figure,
                UndertakingKind.Composition,
                year,
                plan.Objective,
                EntityId.None,
                town.Id,
                EntityId.None,
                years,
                plan.Motive,
                plan.Cause,
                plan.Source,
                year + Allowed(years)));
        }
    }

    /// <summary>Somebody nobody remembers, found in a book of the town (#239), or none.</summary>
    private static Subject? LongDead(WorldState world, Settlement town, int year, IRng rng) =>
        Legends.Find(world, town, year, rng) is { } found
            ? new Subject(
                found.Subject.Id, Legends.Objective, MemoryKind.Ambition, EventKind.ArtifactCreated, found.Book.Id)
            : null;

    /// <summary>
    /// Whom the book is about: somebody the scribe had a tie to, or something their realm has lost.
    /// </summary>
    /// <remarks>
    /// Never the scribe, and nobody whose life is already written: a second life of the same person
    /// is what a copy is for, and one long after is a legend (<see cref="Legends"/>). The ruler comes
    /// last, because everybody has one, and a scribe who had any nearer tie writes about that.
    /// </remarks>
    private static Subject? SubjectFor(
        WorldState world, Figure scribe, Settlement town, int year, IRng rng)
    {
        if (LostTreasure(world, town.CivilizationId, year) is { } lost
            && rng.Fork("lost-treasure").Chance(LostTreasureShare))
        {
            return new Subject(
                lost.Id, "the history of a lost treasure", MemoryKind.Ambition,
                Treasures.LossEvent(lost.Fate ?? LossFate.LeftBehind), lost.Id);
        }

        var ties = new List<Subject>(4);
        Consider(BondKind.Client, "the life of a patron", MemoryKind.Gratitude);
        Consider(BondKind.Apprentice, "the life of a mentor", MemoryKind.Mentorship);
        Consider(BondKind.Friend, "the life of a friend", MemoryKind.Friendship);
        Consider(
            BondKind.Parent | BondKind.Child | BondKind.Sibling | BondKind.Spouse,
            "the life of a relative",
            MemoryKind.Gratitude);
        if (ties.Count > 0) return rng.Fork("subject").Pick(ties);

        EntityId rulerId = world.Civilizations[town.CivilizationId].CurrentRulerId;
        return Worthy(world, scribe, rulerId, year)
            ? new Subject(
                rulerId, "the life of a ruler", MemoryKind.Gratitude, EventKind.RulerCrowned, rulerId)
            : null;

        void Consider(BondKind role, string objective, MemoryKind motive)
        {
            FigureBond? closest = null;
            foreach (FigureBond bond in scribe.Bonds)
            {
                if ((bond.Kinds & role) == 0 || !Worthy(world, scribe, bond.OtherId, year)) continue;
                if (closest is not null
                    && (bond.Affection < closest.Affection
                        || (bond.Affection == closest.Affection
                            && bond.OtherId.CompareTo(closest.OtherId) > 0)))
                {
                    continue;
                }

                closest = bond;
            }

            if (closest is null) return;

            (EventKind source, EntityId cause) = Beginning(closest);
            ties.Add(new Subject(closest.OtherId, objective, motive, source, cause));
        }
    }

    /// <summary>The event the chronicle holds for how two people came to matter to each other.</summary>
    /// <remarks>
    /// Usually what the bond began with. A first meeting is the exception: it is kept on the two
    /// lives and out of the chronicle, so a bond that began there is told by what came of it.
    /// </remarks>
    private static (EventKind Source, EntityId Cause) Beginning(FigureBond bond)
    {
        if (bond.OriginEventKind != EventKind.AcquaintanceFormed)
        {
            return (bond.OriginEventKind, bond.OriginEntityId);
        }

        if ((bond.Kinds & BondKind.Spouse) != 0) return (EventKind.FigureMarried, bond.OtherId);
        if ((bond.Kinds & BondKind.Friend) != 0) return (EventKind.AffinityDeepened, bond.OtherId);

        return (bond.LastEventKind, bond.LastEntityId);
    }

    /// <summary>Somebody else who lived long enough to have a life, and whose life nobody has written.</summary>
    private static bool Worthy(WorldState world, Figure scribe, EntityId id, int year)
    {
        if (id == scribe.Id || !world.Figures.Contains(id)) return false;

        Figure figure = world.Figures[id];
        if (figure.AgeIn(figure.DeathYear ?? year) < Succession.MajorityAge) return false;

        return !Written(world, TomeContentKind.Biography, id);
    }

    /// <summary>Whether a book of this sort about this subject exists or is being written.</summary>
    private static bool Written(WorldState world, TomeContentKind kind, EntityId subject)
    {
        foreach (Artifact artifact in world.Artifacts)
        {
            if (artifact.TomeContents is { } contents
                && contents.Kind == kind
                && contents.SubjectId == subject)
            {
                return true;
            }
        }

        return IsBeingWritten(world, subject);
    }

    /// <summary>Whether somebody is at work on a book about this subject.</summary>
    internal static bool IsBeingWritten(WorldState world, EntityId subject)
    {
        foreach (Figure figure in world.Figures)
        {
            if (figure.IsAlive
                && Undertakings.Current(figure) is { Kind: UndertakingKind.Composition } work
                && work.TargetId == subject)
            {
                return true;
            }
        }

        return false;
    }

    /// <summary>The realm's latest loss still unwritten, or none.</summary>
    /// <remarks>
    /// A realm's loss is one that lay in a town of its own, or belonged to one of its people, the
    /// last time anybody recorded it. The owner is asked as well because the town a treasure was
    /// taken from is often lost with it. The first in id order wins a tie of years.
    /// </remarks>
    private static Artifact? LostTreasure(WorldState world, EntityId civilizationId, int year)
    {
        Artifact? latest = null;
        foreach (Artifact artifact in world.Artifacts)
        {
            if (artifact.LostYear is not int lost || year - lost > TreasureMemoryYears) continue;
            if (artifact.Kind == ArtifactKind.Tome || artifact.Provenance.Count < 2) continue;

            ArtifactHolding last = artifact.Provenance[^2];
            bool ours = (world.Settlements.Contains(last.SettlementId)
                    && world.Settlements[last.SettlementId].CivilizationId == civilizationId)
                || (world.Figures.Contains(last.OwnerId)
                    && world.Figures[last.OwnerId].CivilizationId == civilizationId);
            if (!ours) continue;

            if (latest is not null && latest.LostYear >= lost) continue;
            if (Written(world, TomeContentKind.ArtifactHistory, artifact.Id)) continue;

            latest = artifact;
        }

        return latest;
    }

    /// <summary>The finished book, kept by its author as the books scribes write today are.</summary>
    private static Artifact Write(
        WorldState world, Figure scribe, FigureUndertaking work, Settlement town, int year)
    {
        TomeContentKind? manual = Manuals.KindOf(work);
        TomeContentKind kind = manual
            ?? (work.Objective == Legends.Objective ? TomeContentKind.Legend
                : work.TargetId.Kind == EntityKind.Artifact ? TomeContentKind.ArtifactHistory
                : TomeContentKind.Biography);
        TomeContents contents = Tomes.Compose(
            world,
            town,
            world.Civilizations[town.CivilizationId],
            world.Artifacts.NextId,
            year,
            scribe,
            kind,
            manual is null ? work.TargetId : scribe.Id,
            kind == TomeContentKind.Legend ? work.MotiveEntityId : EntityId.None);

        Artifact book = Treasures.Create(
            world,
            town,
            ArtifactKind.Tome,
            scribe.Id,
            EntityId.None,
            year,
            scribe.Id,
            contents,
            patronId: scribe.Id);

        if (world.Figures.Contains(work.TargetId) && world.Figures[work.TargetId].IsAlive)
        {
            LifeStories.Remember(
                world.Figures[work.TargetId],
                MemoryKind.Gratitude,
                year,
                EventKind.UndertakingCompleted,
                scribe.Id,
                town.Id,
                0.45);
        }

        return book;
    }

    // -----------------------------------------------------------------------
    // Who may begin
    // -----------------------------------------------------------------------

    /// <summary>One person's own stream for one year's decision.</summary>
    private static IRng Turn(WorldState world, string decision, Figure figure, int year) =>
        world.Root.Fork(decision, figure.Id.ToDiscriminator()).Fork("year", year);

    /// <summary>The town this person could begin a work in this year, or none.</summary>
    private static Settlement? Bench(WorldState world, Figure figure, int year)
    {
        if (!Undertakings.CanStart(figure, year)) return null;
        foreach (FigureUndertaking past in figure.Undertakings)
        {
            if (past.Kind is not (UndertakingKind.Commission or UndertakingKind.Composition)) continue;
            if (past.EndYear is int ended && year - ended < RestYears) return null;
        }

        if (LifeStories.Fitness(figure, year) <= 0.0 || figure.IsAwayAt(world.Now)) return null;

        EntityId home = world.ResidenceOf(figure);
        if (!world.Settlements.Contains(home)) return null;

        Settlement town = world.Settlements[home];
        return town.IsActive && town.Tier >= SettlementTier.Town ? town : null;
    }

    /// <summary>Years a work may take before it is given up.</summary>
    /// <remarks>
    /// Twice what it needs and one over, so what ends a work is nearly always something that
    /// happened to somebody and only seldom a run of bad years.
    /// </remarks>
    private static int Allowed(int years) => (years * 2) + 1;
}
