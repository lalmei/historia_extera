using System.Globalization;
using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Events;

namespace HistoryEngine.World;

/// <summary>
/// Declaring wars, fighting battles, sacking towns, and settling the peace.
/// </summary>
/// <remarks>
/// <para>The mutating counterpart to <see cref="Diplomacy"/>, which only reads. Everything here
/// changes the world and writes an event; the systems above decide only <em>whether</em> and
/// <em>when</em>. Keeping the two apart is what lets the war system be short enough to read.</para>
///
/// <para><b>A battle is not a peace.</b> Winning a siege sacks a town; it does not take it.
/// Borders move at the treaty and nowhere else, which is both how it actually worked and what
/// makes <see cref="MakePeace"/> the event a war is remembered for rather than a formality after
/// the fact.</para>
/// </remarks>
public static class Warfare
{
    /// <summary>Share of the levy that actually reaches a given field, at worst and at best.</summary>
    /// <remarks>
    /// Without it, two realms of similar size fight a coin toss every year and the larger one
    /// eventually wins every war by arithmetic. The spread is what lets a smaller realm win a
    /// battle it had no business winning, which is most of what makes a war worth reading about.
    /// </remarks>
    private const double MinCommitment = 0.55;

    private const double MaxCommitment = 1.0;

    /// <summary>Defender's advantage for fighting on ground it knows.</summary>
    private const double HomeGroundBonus = 1.15;

    /// <summary>What walls are worth. The single largest term in a battle.</summary>
    /// <remarks>
    /// Fortification was a yearly dice roll that changed nothing before this milestone. Making it
    /// worth half again a defender's strength is what turns <see cref="CultureValues.Aggression"/>
    /// — which drives wall-building — into a defensive trait as well as an offensive one, and what
    /// gives a small realm a way to survive a large neighbour.
    /// </remarks>
    private const double FortificationBonus = 1.5;

    /// <summary>Steadying effect of somebody, anybody, present on the field to command.</summary>
    /// <remarks>
    /// The floor rather than the whole term. What a commander is worth now depends on which rung of
    /// his realm's army he stands on — see <see cref="Ranks.CommandBonus"/> — and this is what a
    /// king or a spare cousin with no rank at all is worth for turning up.
    /// </remarks>
    private const double CommanderBonus = 1.08;

    /// <summary>Fraction of the smaller army the losing side leaves on the field, at worst and best.</summary>
    private const double MinLoserLosses = 0.18;

    private const double MaxLoserLosses = 0.32;

    private const double MinVictorLosses = 0.06;

    private const double MaxVictorLosses = 0.15;

    /// <summary>Most of its people one battle may cost a single settlement.</summary>
    /// <remarks>
    /// A levy is drawn from everywhere, but the arithmetic that spreads casualties over settlements
    /// in proportion to their size will happily empty a hamlet that contributed forty men. Capping
    /// the share keeps a lost battle from abandoning villages that were never near it.
    /// </remarks>
    private const double MaxSettlementLossFraction = 0.20;

    /// <summary>Population a sack carries off, at its mildest and its worst.</summary>
    private const double MinSackFraction = 0.20;

    private const double MaxSackFraction = 0.45;

    /// <summary>Dead below which a battle's cost is not worth stating.</summary>
    private const int NotableLosses = 25;

    /// <summary>Below this, a settlement is not worth the trouble of sacking.</summary>
    /// <remarks>
    /// Sacking every hamlet an army walked past made a sack the commonest war event in the
    /// chronicle — more than one for every two battles fought — which is precisely backwards. A
    /// sack should be the thing a war is remembered for.
    /// </remarks>
    private const int WorthSacking = 250;

    /// <summary>
    /// How often a copy kept in a sacked town comes through it.
    /// </summary>
    /// <remarks>
    /// Worse odds than the treasury's, which are the odds of being carried off rather than of
    /// surviving: regalia is what an army came for and a scriptorium is what it burns.
    /// </remarks>
    private const double LibrarySurvivesSack = 0.55;

    /// <summary>Odds a standing marshal takes a given field, rather than some other dynast.</summary>
    /// <remarks>
    /// Not one. A realm fights on more than one frontier and a marshal cannot be at both, and a
    /// figure who commands every engagement of a forty-year career is a hero rather than a record.
    /// </remarks>
    private const double MarshalTakesTheField = 0.75;

    /// <summary>Chance a court appoints an adult dynast when the ruler stays home.</summary>
    private const double OfficerTakesField = 0.72;

    /// <summary>Odds the realm's own ranking officer takes a field the marshal is not on.</summary>
    /// <remarks>
    /// High, and it should be: the alternative this displaces is a cousin. What keeps it short of
    /// certainty is that a realm fights on more than one frontier, which is the same reason
    /// <see cref="MarshalTakesTheField"/> is not one — and the fraction it leaves is what still
    /// puts dynasts on battlefields, which is where several of them die.
    /// </remarks>
    private const double RankingOfficerCommands = 0.70;

    /// <summary>
    /// Accumulated advantage at which one side can dictate terms.
    /// </summary>
    /// <remarks>
    /// Roughly three clear victories, and set against how many battles a war actually contains
    /// rather than against how decisive the number sounds. At four battles' worth, half of all
    /// wars ended in a stalemate that transferred nothing — which is not implausible history, but
    /// it is a chronicle in which most wars have no consequence to write down.
    /// </remarks>
    public const double DecisiveScore = 1.8;

    /// <summary>Advantage above <see cref="DecisiveScore"/> that buys one more region at the table.</summary>
    private const double ScorePerExtraRegion = 1.6;

    /// <summary>Most regions one peace may transfer, however total the victory.</summary>
    private const int MaxCededRegions = 3;

    // -----------------------------------------------------------------------
    // Declaration
    // -----------------------------------------------------------------------

    /// <summary>Opens a war and records it.</summary>
    public static War Declare(
        WorldState world,
        Civilization aggressor,
        Civilization defender,
        CasusBelli cause,
        EntityId claimedRelicId,
        EntityId aggressorReligionId,
        EntityId defenderReligionId,
        IReadOnlyList<Region> frontier,
        int year)
    {
        EntityId id = world.Wars.NextId;

        var war = new War(
            id,
            NameWar(world, aggressor, defender, cause, claimedRelicId, frontier),
            aggressor.Id,
            defender.Id,
            cause,
            claimedRelicId,
            aggressorReligionId,
            defenderReligionId,
            year);

        world.Wars.Add(war);
        Campaigns.NoteWar(world, war, year);

        // Somebody decided this. Until now the chronicle recorded that one realm attacked another
        // and left out the person whose ambition, grievance or piety the war system had just
        // finished reading — so three centuries of wars read as weather. The declaring ruler goes
        // in by name, and into the references so the war lands on their page.
        var declaration = Chronicle.Data(("cause", DeclarationCause(world, war)));
        var references = new List<EntityId>(
            CauseReferences(claimedRelicId, aggressorReligionId, defenderReligionId)
            ?? Array.Empty<EntityId>());

        if (world.NamePerson(declaration, "ruler", aggressor.CurrentRulerId))
        {
            references.Add(aggressor.CurrentRulerId);
        }

        if (!defender.CurrentRulerId.IsNone && defender.CurrentRulerId != aggressor.CurrentRulerId)
        {
            references.Add(defender.CurrentRulerId);
        }

        world.Chronicle.Record(
            year,
            EventKind.WarDeclared,
            aggressor.Id,
            obj: defender.Id,
            location: war.Id,
            extra: references.Count == 0 ? null : references,
            data: declaration);

        return war;
    }

    /// <summary>Brings an ally into a war already running.</summary>
    public static void Join(
        WorldState world, War war, Civilization joiner, Civilization calledBy, bool attacking, int year)
    {
        List<EntityId> side = attacking ? war.Attackers : war.Defenders;
        if (side.Contains(joiner.Id)) return;

        side.Add(joiner.Id);

        EntityId[]? extra = null;
        if (world.Figures.Contains(joiner.CurrentRulerId))
        {
            Figure ruler = world.Figures[joiner.CurrentRulerId];
            Campaigns.NoteRuler(world, ruler, joiner, year);
            extra = new[] { ruler.Id };
        }

        world.Chronicle.Record(
            year, EventKind.WarJoined, joiner.Id, obj: war.Id, location: calledBy.Id, extra: extra);
    }

    // -----------------------------------------------------------------------
    // Battles
    // -----------------------------------------------------------------------

    /// <summary>
    /// How far behind the aggressor must fall before the defender takes the offensive.
    /// </summary>
    /// <remarks>
    /// <para>Hysteresis, and it is not cosmetic. Handing the initiative to whichever side is ahead
    /// — the obvious rule — makes the war score an oscillator rather than a random walk, because
    /// the side attacking is the side giving up the defender's advantage and so the side likely to
    /// lose the next battle. The score is pushed back across zero every time it crosses, never
    /// reaches a decisive margin, and every war runs to the exhaustion cap: on seed 42 four wars
    /// in six ran the full twenty-five years and one of them fought seventeen battles.</para>
    ///
    /// <para>With a band, a war has a direction. The aggressor presses until it is clearly losing,
    /// the defender counter-attacks, and whoever is winning by then goes on winning.</para>
    /// </remarks>
    private const double InitiativeSwing = 1.0;

    /// <summary>How long an investment runs before it reaches a decision of its own.</summary>
    /// <remarks>
    /// Forty-five to one hundred and twenty days for an open town, thirty days more behind real
    /// walls. The lower end lets a siege finish inside the season that opened it; the upper end
    /// deliberately crosses a season boundary, where weather or a relief campaign gets a chance to
    /// end it first. These are the first timing constants, and are measured with the rest of M13
    /// rather than disguised as historical precision.
    /// </remarks>
    private const int MinSiegeDays = 45;

    private const int MaxSiegeDaysExclusive = 121;

    private const int FortifiedSiegeDays = 30;

    /// <summary>
    /// Fights one engagement, or does nothing if the two sides cannot reach each other.
    /// </summary>
    /// <remarks>
    /// The aggressor presses the war it started. A defender that has driven the score past
    /// <see cref="InitiativeSwing"/> takes the offensive instead, which is the counter-offensive —
    /// the most legible thing a war that turned can do, and the only way a defender ever takes
    /// ground.
    /// </remarks>
    public static Battle? Fight(WorldState world, War war, Stamp now, IRng rng)
    {
        int year = now.Year;
        bool attackersHaveInitiative = war.Score > -InitiativeSwing;

        IReadOnlyList<EntityId> attacking = attackersHaveInitiative ? war.Attackers : war.Defenders;
        IReadOnlyList<EntityId> defending = attackersHaveInitiative ? war.Defenders : war.Attackers;

        if (!FindField(
                world, attacking, defending, rng,
                out Civilization? invader, out Civilization? holder, out Region? field))
        {
            return null;
        }

        Settlement? contested = SettlementIn(world, field!, holder!);

        // Decided once, because the name depends on it and so does the battle: a place this army
        // already holds is fought over in the open rather than invested, and it must not be called
        // a siege in one line and resolved as a field action in the next.
        bool isSiege = IsSiege(contested, invader!.Id);

        var battle = new Battle(
            world.Battles.NextId,
            NameBattle(world, field!, contested, isSiege),
            war.Id,
            now,
            field!.Id)
        {
            SettlementId = contested?.Id ?? EntityId.None,
            IsSiege = isSiege,
            AttackerId = invader!.Id,
            DefenderId = holder!.Id,
        };

        int attackerForce = Commit(world, attacking, rng);
        int defenderForce = Commit(world, defending, rng);
        attackerForce += Companies.MenFor(world, war, attacking);
        defenderForce += Companies.MenFor(world, war, defending);

        battle.AttackerStrength = attackerForce;
        battle.DefenderStrength = defenderForce;

        battle.AttackerCommanderId = Commander(world, invader, year, rng);
        battle.DefenderCommanderId = Commander(world, holder, year, rng);

        world.Battles.Add(battle);
        war.BattleIds.Add(battle.Id);
        Campaigns.NoteBattle(world, war, battle, year);
        if (world.Features.HardSeasons is { } seasons) LeaveHarvest(world, seasons, war, now);

        if (battle.IsSiege)
        {
            battle.SiegeOutcome = SiegeOutcome.Ongoing;

            int duration = rng.NextInt(MinSiegeDays, MaxSiegeDaysExclusive);
            if (contested!.IsFortified) duration += FortifiedSiegeDays;

            Stamp due = world.Config.Calendar.Plus(now, duration);
            world.Docket.Schedule(due, DocketKind.SiegeResolves, battle.Id);

            world.Chronicle.Record(
                year,
                EventKind.SiegeBegan,
                battle.Id,
                obj: battle.AttackerId,
                location: battle.SettlementId,
                extra: Participants(war, battle),
                data: SiegeData(world, battle, duration, year));

            return battle;
        }

        ResolveBattle(world, war, battle, contested, now, rng);
        return battle;
    }

    /// <summary>The unresolved investment currently consuming this war's campaign, if any.</summary>
    public static Battle? ActiveSiege(WorldState world, War war)
    {
        for (int i = war.BattleIds.Count - 1; i >= 0; i--)
        {
            Battle battle = world.Battles[war.BattleIds[i]];
            if (battle.IsSiege && battle.SiegeOutcome == SiegeOutcome.Ongoing) return battle;
        }

        return null;
    }

    /// <summary>
    /// Resolves an investment at its scheduled decision, or when a relief campaign reaches it first.
    /// </summary>
    /// <remarks>
    /// The stream is forked on the siege and the day, never on queue position. Scheduling an
    /// unrelated episode before this one therefore cannot move its outcome — the docket contract
    /// applied to the first war episode that uses it.
    /// </remarks>
    public static void ResolveSiege(WorldState world, Battle battle, Stamp at, bool relief = false)
    {
        if (!battle.IsSiege || battle.SiegeOutcome != SiegeOutcome.Ongoing) return;

        if (!world.Wars.Contains(battle.WarId)) return;
        War war = world.Wars[battle.WarId];

        if (!war.IsActive
            || !world.Civilizations.Contains(battle.AttackerId)
            || !world.Civilizations.Contains(battle.DefenderId)
            || !world.Civilizations[battle.AttackerId].IsActive
            || !world.Civilizations[battle.DefenderId].IsActive)
        {
            LiftSiege(world, battle, at, "the war had passed it by");
            return;
        }

        if (!world.Settlements.Contains(battle.SettlementId))
        {
            LiftSiege(world, battle, at, "there was no place left to invest");
            return;
        }

        Settlement contested = world.Settlements[battle.SettlementId];
        if (!contested.IsActive || contested.CivilizationId != battle.DefenderId)
        {
            LiftSiege(world, battle, at, "the place no longer answered to its defender");
            return;
        }

        IRng rng = world.Root
            .Fork(relief ? "war-siege-relief" : "war-siege-decision", battle.Id.ToDiscriminator())
            .Fork("on", world.Config.Calendar.AbsoluteDay(at));

        ResolveBattle(world, war, battle, contested, at, rng);
    }

    /// <summary>Ends an investment without an engagement deciding it.</summary>
    public static void LiftSiege(WorldState world, Battle battle, Stamp at, string cause)
    {
        if (!battle.IsSiege || battle.SiegeOutcome != SiegeOutcome.Ongoing) return;

        battle.SiegeOutcome = SiegeOutcome.Lifted;
        battle.EndYear = at.Year;
        battle.EndDay = at.Day;
        battle.VictorId = battle.DefenderId;
        Campaigns.SettleBattle(world, battle);

        if (!world.Wars.Contains(battle.WarId)) return;

        War war = world.Wars[battle.WarId];
        world.Chronicle.Record(
            at.Year,
            EventKind.SiegeLifted,
            battle.Id,
            obj: battle.DefenderId,
            location: battle.SettlementId,
            extra: Participants(war, battle),
            data: Chronicle.Data(("cause", cause)));

        Campaigns.ResolveConsequences(world, battle, at.Year);
        LifeStories.ResolveBattle(world, battle, at.Year);
    }

    /// <summary>Applies the decision shared by an immediate field battle and a siege's last day.</summary>
    private static void ResolveBattle(
        WorldState world,
        War war,
        Battle battle,
        Settlement? contested,
        Stamp at,
        IRng rng)
    {
        Region field = world.Regions[battle.RegionId];

        double attackerPower = battle.AttackerStrength
            * CommandOf(world, battle.AttackerCommanderId);

        double defenderPower = battle.DefenderStrength
            * HomeGroundBonus
            * DefenceOf(field, contested, battle.IsSiege)
            * CommandOf(world, battle.DefenderCommanderId);

        // Both sides being nothing is possible when a realm has been reduced to hamlets; a coin
        // toss is the honest answer, and the levies are too small for the result to matter.
        double total = attackerPower + defenderPower;
        bool attackerWins = total <= 0.0
            ? rng.Chance(0.5)
            : rng.Chance(attackerPower / total);

        Civilization invader = world.Civilizations[battle.AttackerId];
        Civilization holder = world.Civilizations[battle.DefenderId];

        battle.VictorId = attackerWins ? invader.Id : holder.Id;

        if (battle.IsSiege)
        {
            battle.SiegeOutcome = attackerWins ? SiegeOutcome.Carried : SiegeOutcome.Relieved;
        }

        battle.EndYear = at.Year;
        battle.EndDay = at.Day;
        Campaigns.SettleBattle(world, battle);

        // Only the two realms that actually met on the field carry the memory of it. A coalition
        // partner that sent no levy to this battle is not marked by a day it did not have.
        (attackerWins ? invader : holder).Fortunes.WonABattle();
        (attackerWins ? holder : invader).Fortunes.LostABattle();

        // The place the fighting stood on remembers it too: a town that held its walls is not
        // the same town as one that saw them carried, and the realm's mood is the wrong grain
        // for that.
        if (contested is not null)
        {
            if (attackerWins) contested.Fortunes.LostABattle();
            else contested.Fortunes.WonABattle();
        }

        int contestedForce = Math.Max(1, Math.Min(battle.AttackerStrength, battle.DefenderStrength));
        int victorLosses = (int)(contestedForce * rng.NextDouble(MinVictorLosses, MaxVictorLosses));
        int loserLosses = (int)(contestedForce * rng.NextDouble(MinLoserLosses, MaxLoserLosses));

        battle.AttackerLosses = attackerWins ? victorLosses : loserLosses;
        battle.DefenderLosses = attackerWins ? loserLosses : victorLosses;

        bool invaderIsWarAttacker = war.IsAttacker(battle.AttackerId);
        IReadOnlyList<EntityId> attacking = invaderIsWarAttacker ? war.Attackers : war.Defenders;
        IReadOnlyList<EntityId> defending = invaderIsWarAttacker ? war.Defenders : war.Attackers;

        TakeCasualties(world, attacking, battle.AttackerLosses);
        TakeCasualties(world, defending, battle.DefenderLosses);

        war.AttackerLosses += invaderIsWarAttacker ? battle.AttackerLosses : battle.DefenderLosses;
        war.DefenderLosses += invaderIsWarAttacker ? battle.DefenderLosses : battle.AttackerLosses;

        // The butcher's bill is stated only when there was one. A rout that cost three men reads
        // far better as "Heraanes prevailed at the Battle of Vikrastad" than with the figure
        // attached, and the tail of a war against a realm with nothing left is full of them.
        var record = Chronicle.Data(("region", world.NameOf(field.Id)));
        if (battle.TotalLosses >= NotableLosses)
        {
            record["losses"] = battle.TotalLosses.ToString(CultureInfo.InvariantCulture);
        }

        // A battle has a loser, and the line used to leave them out: every field in the history was
        // won by one realm against nobody. The odds are what the strengths already say — a win
        // against heavier numbers is the one a chronicle remembers, and a crushing weight of
        // numbers is why another was never in doubt.
        bool attackerWon = battle.VictorId == battle.AttackerId;
        EntityId beaten = attackerWon ? battle.DefenderId : battle.AttackerId;
        if (!beaten.IsNone) record["loser"] = world.NameOf(beaten);
        if (Odds(
                attackerWon ? battle.AttackerStrength : battle.DefenderStrength,
                attackerWon ? battle.DefenderStrength : battle.AttackerStrength) is { } odds)
        {
            record["odds"] = odds;
        }

        Seasons.Note(record, world, field.Id, at.Year);

        // The winning commander was already in the event's references and had been since sieges
        // learned to keep one — it was only the sentence that left them out, so every battle in
        // the history was won by a realm and by nobody. Named only when they led in person; an
        // army sent without its king reads as the realm's victory, which is what it was.
        world.NamePerson(
            record,
            "victor",
            battle.VictorId == battle.AttackerId
                ? battle.AttackerCommanderId
                : battle.DefenderCommanderId);

        world.Chronicle.Record(
            at.Year,
            EventKind.BattleFought,
            battle.Id,
            obj: battle.VictorId,
            location: contested?.Id ?? EntityId.None,
            extra: Participants(war, battle),
            data: record);

        // Score is kept from the war aggressor's point of view whoever holds the initiative, so
        // the peace can read it without asking who was attacking in which year.
        double swing = Swing(battle, contestedForce);
        bool warAttackersWon = war.IsAttacker(battle.VictorId);
        war.Score += warAttackersWon ? swing : -swing;

        if (attackerWins && contested is not null)
        {
            MaybeSack(world, war, battle, contested, at.Year, rng);

            // Storming a place is how an army comes to hold it, and until this the chronicle had
            // no way to say so: the outcome was written on the battle and the town went on
            // answering to the realm that had just lost it, which is why the same walls could be
            // carried three years running. Recorded after the sack, so a town that was put to the
            // sack reads as sacked and then garrisoned rather than the other way round.
            if (battle.SiegeOutcome == SiegeOutcome.Carried) Occupy(world, battle, contested, at.Year);
        }

        // A garrison holds a town only until somebody throws it out. Winning at a place one owns
        // in law and does not hold in fact is what retaking it means, and without this the only
        // way an occupation could end was a treaty — so the counterattacks that replaced the old
        // repeat sieges would all have been fought for nothing.
        if (contested is not null
            && contested.IsOccupied
            && battle.VictorId == contested.CivilizationId)
        {
            EndOccupation(world, contested, at.Year, ceded: false, retaken: true);
        }

        // Losses and any sack are final now. Consequences use those recorded facts and one
        // battle/figure fork apiece; the memories and undertakings then interpret the result.
        Campaigns.ResolveConsequences(world, battle, at.Year);
        LifeStories.ResolveBattle(world, battle, at.Year);
    }

    /// <summary>Puts a stormed settlement under the storming realm's garrison.</summary>
    /// <remarks>
    /// A place already held by this army is not taken again — the guard matters because relief and
    /// the scheduled decision can both resolve the same investment, and because a town retaken by
    /// its owner and stormed a second time is a real sequence that should read as two occupations
    /// rather than as one that never ended.
    /// </remarks>
    private static void Occupy(WorldState world, Battle battle, Settlement contested, int year)
    {
        if (contested.OccupierId == battle.AttackerId) return;

        contested.OccupierId = battle.AttackerId;
        contested.OccupiedSinceYear = year;
        contested.Fortunes.LandLost();

        var data = new DetMap<string, string>();
        world.NamePerson(data, "captain", battle.AttackerCommanderId);
        Seasons.Note(data, world, contested.Id, year);

        world.Chronicle.Record(
            year,
            EventKind.SettlementOccupied,
            contested.Id,
            obj: battle.AttackerId,
            location: contested.RegionId,
            extra: new[] { battle.WarId, battle.Id, battle.DefenderId, battle.AttackerCommanderId },
            data: data.Count == 0 ? null : data);
    }

    /// <summary>
    /// Ends an occupation, either because a treaty confirmed it or because it gave the place back.
    /// </summary>
    /// <remarks>
    /// <para><paramref name="ceded"/> is the difference between the two endings and deliberately
    /// writes nothing when true: the region changing hands is already recorded by
    /// <see cref="Realms.Cede"/>, and a town that has just become its occupier's by treaty has not
    /// been "given up" by anyone. Only a garrison that left is news.</para>
    ///
    /// <para><paramref name="retaken"/> changes the wording rather than the effect. A town fought
    /// back into its owner's hands and one handed over at a conference table are the same state
    /// afterwards and were not the same event, and a chronicle that calls a storming a negotiated
    /// withdrawal is worse than one that says nothing.</para>
    /// </remarks>
    public static void EndOccupation(
        WorldState world, Settlement held, int year, bool ceded, bool retaken = false)
    {
        if (!held.IsOccupied) return;

        EntityId occupier = held.OccupierId;
        int? since = held.OccupiedSinceYear;

        held.OccupierId = EntityId.None;
        held.OccupiedSinceYear = null;

        if (ceded) return;

        // The garrison marched home: the place has its walls back, which is the relief
        // LandTaken records, and not a conquest of anyone else's.
        held.Fortunes.LandTaken();

        var data = new DetMap<string, string>();
        if (since is int from && year > from) data["years"] = Chronicle.Years(year - from);
        if (retaken) data["manner"] = "by force of arms";

        world.Chronicle.Record(
            year,
            EventKind.SettlementRestored,
            held.Id,
            obj: occupier,
            location: held.CivilizationId,
            data: data.Count == 0 ? null : data);
    }

    private static bool Commands(WorldState world, EntityId figureId) =>
        !figureId.IsNone && world.Figures.Contains(figureId) && world.Figures[figureId].IsAlive;

    /// <summary>What this side's command is worth, as a multiple of the strength it brought.</summary>
    /// <remarks>
    /// One for a headless army, <see cref="CommanderBonus"/> for anyone at all, and more for a
    /// realm's own senior officers. It is the payoff for the ladder existing: a realm that has kept
    /// its captains alive through a long war fights the next battle better than one that has not.
    /// </remarks>
    private static double CommandOf(WorldState world, EntityId commanderId)
    {
        if (!Commands(world, commanderId)) return 1.0;

        return Ranks.CommandBonus(world.Figures[commanderId].Rank);
    }

    /// <summary>
    /// How much one battle moves the war.
    /// </summary>
    /// <remarks>
    /// A margin rather than a win: a battle that cost the loser three men for every one is worth
    /// far more than one decided by a handful, and a siege carried is worth more again because it
    /// opens a road. Without the margin term every engagement counts the same and a war is
    /// decided by whoever wins three coin tosses first.
    /// </remarks>
    private static double Swing(Battle battle, int contestedForce)
    {
        int winnerLosses = battle.VictorId == battle.AttackerId
            ? battle.AttackerLosses
            : battle.DefenderLosses;

        int loserLosses = battle.TotalLosses - winnerLosses;

        double margin = DetMath.Clamp01((loserLosses - winnerLosses) / (double)contestedForce);
        double swing = 0.5 + margin;

        if (battle.IsSiege && battle.VictorId == battle.AttackerId) swing += 0.5;

        return swing;
    }

    /// <summary>How deep into the defender's territory a campaign will look for something to fight over.</summary>
    /// <remarks>
    /// Three regions. One would send every army at the single nearest province whatever stood in
    /// it; letting the whole territory compete would have a campaign open by besieging the
    /// defender's largest city wherever in the realm it happened to be.
    /// </remarks>
    private const int FrontDepth = 3;

    /// <summary>Finds somewhere on the defending coalition's front that the attacking one can reach.</summary>
    /// <remarks>
    /// Principals first, so the war is normally fought between the two realms that started it, and
    /// an ally's territory only becomes the front when there is no other. A coalition that cannot
    /// reach its enemy at all fights no battles and the war ends in exhaustion, which is the right
    /// outcome for two realms with a continent between them.
    /// </remarks>
    private static bool FindField(
        WorldState world,
        IReadOnlyList<EntityId> attacking,
        IReadOnlyList<EntityId> defending,
        IRng rng,
        out Civilization? invader,
        out Civilization? holder,
        out Region? field)
    {
        foreach (EntityId attackerId in attacking)
        {
            Civilization attacker = world.Civilizations[attackerId];
            if (!attacker.IsActive) continue;

            foreach (EntityId defenderId in defending)
            {
                Civilization defender = world.Civilizations[defenderId];
                if (!defender.IsActive) continue;

                List<Region> front = Diplomacy.Frontline(world, attacker, defender);
                if (front.Count == 0) continue;

                invader = attacker;
                holder = defender;
                field = Objective(world, front, defender, rng);
                return true;
            }
        }

        invader = null;
        holder = null;
        field = null;
        return false;
    }

    /// <summary>Weight an empty province carries against a populated one, when a campaign chooses.</summary>
    private const double EmptyGroundAppeal = 300.0;

    /// <summary>
    /// The province on the front this year's campaign goes for.
    /// </summary>
    /// <remarks>
    /// <para>Armies march on towns, so the choice is weighted by population — but weighted, not
    /// decided. Always taking the largest sends a war back to the same walls every single year:
    /// on seed 42 one thirteen-year war produced ten engagements at one town and a chronicle line
    /// reading "the 16th Siege of Ascula". A weighted draw keeps the important place important
    /// while letting a campaign go somewhere else, which is what a war looks like.</para>
    /// </remarks>
    private static Region Objective(
        WorldState world, List<Region> front, Civilization holder, IRng rng)
    {
        int depth = Math.Min(FrontDepth, front.Count);

        var weights = new double[depth];
        double total = 0.0;

        for (int i = 0; i < depth; i++)
        {
            Settlement? settlement = SettlementIn(world, front[i], holder);
            weights[i] = (settlement?.Population ?? 0) + EmptyGroundAppeal;
            total += weights[i];
        }

        double roll = rng.NextDouble() * total;

        for (int i = 0; i < depth; i++)
        {
            roll -= weights[i];
            if (roll < 0.0) return front[i];
        }

        return front[depth - 1];
    }

    private static Settlement? SettlementIn(WorldState world, Region region, Civilization owner)
    {
        Settlement? found = null;

        foreach (EntityId id in owner.SettlementIds)
        {
            Settlement settlement = world.Settlements[id];
            if (!settlement.IsActive || settlement.RegionId != region.Id) continue;

            if (found is null || settlement.Population > found.Population) found = settlement;
        }

        return found;
    }

    /// <summary>
    /// A settlement is besieged rather than merely fought over once it is worth investing.
    /// </summary>
    /// <remarks>
    /// <para>A hamlet has nothing to stand behind, so a battle in its region is a field battle that
    /// happens to be near it. Gating on walls or on a town keeps sieges meaning something and
    /// keeps the fortification bonus from applying to open ground.</para>
    ///
    /// <para>A place this army already garrisons is not invested either, whatever its walls: there
    /// is nothing to besiege in a town one is standing in, and without the test a campaign will
    /// find the same fallen town year after year and produce a Second, Third and Fourth Siege of
    /// somewhere it took the first time. Fighting can still happen in the region — the owner
    /// marching back to retake it is exactly the field battle this leaves available.</para>
    /// </remarks>
    private static bool IsSiege(Settlement? settlement, EntityId invader) =>
        settlement is not null
        && settlement.OccupierId != invader
        && (settlement.IsFortified || settlement.Tier >= SettlementTier.Town);

    /// <summary>Terrain and walls, as a multiplier on the defender.</summary>
    /// <remarks>
    /// Takes the battle's own answer to whether this is a siege rather than asking the settlement
    /// again. The two used to be the same question; once an army can be standing inside the place
    /// it is fighting over, they are not, and walls should count for the defence only when
    /// somebody is actually behind them.
    /// </remarks>
    private static double DefenceOf(Region region, Settlement? contested, bool isSiege)
    {
        // High ground and broken country, both read straight off the region's cached statistics.
        double terrain = 1.0 + (0.25 * DetMath.InverseLerp(400.0, 2000.0, region.MeanHeight));
        if (region.HasRiver) terrain += 0.08;
        if (region.Biome == Biome.Wetland) terrain += 0.10;

        if (isSiege && contested!.IsFortified) terrain *= FortificationBonus;

        return terrain;
    }

    /// <summary>What a coalition actually puts on this field, after the levy and the roads.</summary>
    private static int Commit(WorldState world, IReadOnlyList<EntityId> coalition, IRng rng) =>
        (int)(Diplomacy.Levy(world, coalition) * rng.NextDouble(MinCommitment, MaxCommitment));

    /// <summary>The ruler, or an adult dynast appointed when the ruler stays home.</summary>
    /// <remarks>
    /// A chiefdom's leader is expected to fight and a republic's consul mostly is not, so the
    /// chance is drawn from government as well as from how martial the culture is. It is also the
    /// only way a ruler dies of anything but age or illness at a believable rate, which is what
    /// makes a war able to end a dynasty. A ruler who stays home no longer leaves a blank command
    /// slot: courts entrust campaigns to adult dynasts, giving cadets and heirs a military life the
    /// chronicle can follow and a battlefield on which they can die.
    /// </remarks>
    private static EntityId Commander(
        WorldState world, Civilization civilization, int year, IRng rng)
    {
        if (!world.Figures.Contains(civilization.CurrentRulerId)) return EntityId.None;

        Figure ruler = world.Figures[civilization.CurrentRulerId];
        if (!ruler.IsAlive) return EntityId.None;

        // A child on the throne does not lead an army; the regent governs, not campaigns.
        if (ruler.AgeIn(year) < Succession.MajorityAge) return EntityId.None;

        Culture culture = world.CultureOf(civilization);
        double chance = culture.Government switch
        {
            // Government form is the people's constitution, not the ruler's mood.
            GovernmentForm.Chiefdom => 0.80,
            GovernmentForm.Monarchy => 0.60,
            GovernmentForm.Theocracy => 0.35,
            GovernmentForm.Oligarchy => 0.30,
            _ => 0.25,
        };

        // Whether this particular ruler rides out is theirs to decide, so it takes the realm's
        // effective aggression: a cautious king of a warlike people sends someone else, and so
        // does a bold one whose realm has just been bled white.
        if (LifeStories.Fitness(ruler, year) > 0.0
            && Campaigns.Readiness(ruler, year) > 0.0
            && rng.Chance(chance * DetMath.Lerp(0.6, 1.3, world.ValuesFor(civilization).Aggression)))
        {
            return ruler.Id;
        }

        IRng officers = rng.Fork("officer", civilization.Id.ToDiscriminator());
        if (!officers.Chance(OfficerTakesField)) return EntityId.None;

        // A realm with a standing marshal has mostly answered the question of who commands — but
        // only mostly, and deliberately. Handing every campaign to one man collapses the variance
        // that made 216 of 604 named commands go to non-rulers: he either dies in his first season
        // or appears undefeated for thirty years, and no other cadet ever sees a battlefield.
        Figure? marshal = Offices.HolderOf(world, civilization, OfficeKind.Marshal);
        if (marshal is not null
            && marshal.AgeIn(year) >= Succession.MajorityAge
            && LifeStories.Fitness(marshal, year) > 0.0
            && Campaigns.Readiness(marshal, year) > 0.0
            && officers.Chance(MarshalTakesTheField))
        {
            return marshal.Id;
        }

        // Failing him, the army has its own answer. A realm that has raised a captain has somebody
        // whose whole career was preparation for this, and handing the host instead to whichever
        // adult cousin the court could spare — which is what happened before the ladder existed —
        // is the substitution the rank model was written to stop making.
        Figure? officer = Ranks.RankingOfficer(world, civilization, year);
        if (officer is not null
            && officer.Id != ruler.Id
            && officers.Chance(RankingOfficerCommands))
        {
            return officer.Id;
        }

        var candidates = new List<Figure>();
        foreach (Figure kin in Succession.Kin(world, civilization))
        {
            if (!kin.IsAlive || kin.Id == ruler.Id) continue;
            if (kin.CivilizationId != civilization.Id) continue;
            if (kin.AgeIn(year) < Succession.MajorityAge) continue;
            if (LifeStories.Fitness(kin, year) <= 0.0) continue;
            if (Campaigns.Readiness(kin, year) <= 0.0) continue;

            candidates.Add(kin);
        }

        return candidates.Count == 0 ? EntityId.None : officers.Pick(candidates).Id;
    }

    // -----------------------------------------------------------------------
    // Sacking
    // -----------------------------------------------------------------------

    /// <summary>With <see cref="WorldFeatures.HardSeasons"/>, a levy in the harvest quarter costs the realm part of its food.</summary>
    private static void LeaveHarvest(WorldState world, HardSeasons seasons, War war, Stamp now)
    {
        int quarter = now.Day / world.Config.Calendar.DaysPerSeason;
        foreach (EntityId id in war.Attackers.Concat(war.Defenders))
        {
            Civilization realm = world.Civilizations[id];
            if (!seasons.LeaveInField(world, war, realm, quarter)) continue;
            world.Chronicle.Record(now.Year, EventKind.HarvestLeftStanding, id, location: realm.CapitalId, extra: new[] { war.Id });
        }
    }

    /// <summary>An army comes to a winter place whose people are away with their herds. Told once in a war.</summary>
    private static void FoundEmpty(WorldState world, War war, Battle battle, Settlement target, int year)
    {
        if (world.Features.Nomads?.Moving(target.Id) is not { } camp || camp.MissedBy == war.Id) return;
        camp.MissedBy = war.Id;
        world.Chronicle.Record(
            year, EventKind.HerdersAway, target.Id, obj: battle.AttackerId, location: camp.At, extra: new[] { war.Id });
    }

    /// <summary>
    /// Puts a taken settlement to the sack.
    /// </summary>
    /// <remarks>
    /// The immediate cost of losing a siege, and the one thing in this milestone that can empty a
    /// city inside a single year. Walls come down with it, so a sacked town is easier to take the
    /// next time — which is what turns a war into a campaign rather than a series of unrelated
    /// engagements. A settlement reduced far enough is finished off by the settlement lifecycle in
    /// the ordinary way, without war needing its own destruction rule.
    /// </remarks>
    private static void MaybeSack(
        WorldState world, War war, Battle battle, Settlement target, int year, IRng rng)
    {
        int there = NomadState.Present(world, target);
        if (there < target.Population) FoundEmpty(world, war, battle, target, year);
        if (there < WorthSacking) return;
        if (AlreadySacked(world, war, target)) return;

        Civilization sacker = world.Civilizations[battle.AttackerId];

        // Whether a taken town is put to the sack is the commanding realm's decision on the day,
        // not a standing property of its people.
        double chance = DetMath.Lerp(0.30, 0.65, world.ValuesFor(sacker).Aggression);
        if (!rng.Chance(chance)) return;

        int before = target.Population;
        int lost = (int)(there * rng.NextDouble(MinSackFraction, MaxSackFraction));
        if (lost <= 0) return;

        target.Population = Math.Max(0, before - lost);
        target.IsFortified = false;
        battle.Sacked = true;

        Civilization owner = world.Civilizations[target.CivilizationId];
        owner.Population = Math.Max(0, owner.Population - lost);

        owner.Fortunes.TownSacked();
        sacker.Fortunes.SackedATown();
        target.Fortunes.TownSacked();

        List<Figure> fallen = ResidentCasualties(world, battle, target);
        DetMap<string, string> sacking = Sacking(world, battle, lost);
        Seasons.Note(sacking, world, target.Id, year);

        world.Chronicle.Record(
            year,
            EventKind.SettlementSacked,
            target.Id,
            obj: sacker.Id,
            location: target.RegionId,
            extra: Sacked(war, battle, owner, fallen),
            data: sacking);

        // The cause precedes its named casualties, as a disaster's does.
        foreach (Figure figure in fallen)
        {
            Houses.Die(
                world,
                figure,
                year,
                DeathCause.Battle,
                // A bare noun phrase, for the reason Hardships.Detail carries one: the
                // obituary template and both viewer pages supply the "of" themselves.
                "the sack of " + target.Name,
                new[] { battle.Id, war.Id });
        }

        // Everyone who lived. The dead above are already dead by the time this runs and are not
        // rolled a second time; this is the wound and the memory the survivors carry out.
        Hardships.Record(
            world,
            target,
            HardshipKind.Sack,
            lost / (double)before,
            year,
            EventKind.SettlementSacked,
            battle.Id,
            new[] { war.Id });

        // What the place was keeping goes home with the army, or does not survive the night.
        // Recorded after the sack so the chronicle reads in the order it happened.
        Treasures.Loot(world, target, sacker, year, rng);

        // Copies are not plunder. Nobody carries a town's working library home, so what the fire
        // and the night take is simply gone — which is the only way a reading somebody wrote
        // down can be lost while its town goes on standing.
        Tomes.LoseCopies(world, target, year, "in the sack", fate: null, LibrarySurvivesSack, rng);

        // Nor are workshops. A heavy enough sack ends the learned crafts the town held (#251).
        Practices.Sacked(world, target, lost / (double)before, year);
        Literacy.Sacked(target, lost / (double)before);
    }

    /// <summary>
    /// Named people who were in the town when it fell.
    /// </summary>
    /// <remarks>
    /// <para>The exposure a governorship exists to create, and the one the offices design named
    /// first. A figure's residence is a realm for almost everybody, and the court can honestly be
    /// placed only at the capital — but a governor lives in the town they govern, so a storming is
    /// something that can actually reach them.</para>
    ///
    /// <para><b>Sacking rather than the earthquake this was first wired to.</b> Disaster exposure
    /// is correct and fires about once in three worlds: calamities are rare, most fall on
    /// settlements nobody governs, and the per-figure risk is a fraction of an already small
    /// severity. A sack is aimed at a particular town by an army that has just carried it, which
    /// makes it both far likelier to coincide with a governor and a far better thing for a
    /// chronicle to record.</para>
    /// </remarks>
    private static List<Figure> ResidentCasualties(
        WorldState world, Battle battle, Settlement target)
    {
        var fallen = new List<Figure>();

        // A capital's whole court is not in the streets when the walls come down. They still
        // receive siege wounds and trauma below; this only keeps a sack from treating every
        // courtier as exposed like a governor living in a provincial posting.
        if (target.IsCapital) return fallen;

        foreach (Figure figure in world.Figures)
        {
            if (!figure.IsAlive || world.ResidenceOf(figure) != target.Id) continue;
            if (Campaigns.SackKills(world, battle, figure)
                && world.History?.Spares(figure, world.Year) != true)
            {
                fallen.Add(figure);
            }
        }

        return fallen;
    }

    /// <summary>The war, the battle, the dispossessed realm, and anyone named who fell with it.</summary>
    private static EntityId[] Sacked(
        War war, Battle battle, Civilization owner, List<Figure> fallen)
    {
        var ids = new List<EntityId>(3 + fallen.Count) { war.Id, battle.Id, owner.Id };
        foreach (Figure figure in fallen) ids.Add(figure.Id);
        return ids.ToArray();
    }

    /// <summary>
    /// Whether this war has already put this settlement to the sack.
    /// </summary>
    /// <remarks>
    /// Once per war. A town besieged year after year was otherwise sacked year after year — three
    /// times in three years on seed 42, each entry a little smaller than the last, which reads as
    /// a loop rather than as a war. A place has one fortune to lose, and losing it is the thing
    /// the war is remembered for. Across wars it can happen again, a generation having rebuilt it.
    /// </remarks>
    private static bool AlreadySacked(WorldState world, War war, Settlement target)
    {
        foreach (EntityId battleId in war.BattleIds)
        {
            Battle past = world.Battles[battleId];
            if (past.Sacked && past.SettlementId == target.Id) return true;
        }

        return false;
    }

    // -----------------------------------------------------------------------
    // Peace
    // -----------------------------------------------------------------------

    /// <summary>
    /// Ends a war: terms, territory, truces, and the grudge that outlives all three.
    /// </summary>
    /// <remarks>
    /// <para>Every civilization on the losing side gives ground, and it gives it to whichever
    /// member of the winning coalition actually borders it. Handing the whole settlement to the
    /// principal would produce realms holding provinces on the far side of an ally, which nothing
    /// else in the simulation can explain and expansion would then try to reach across.</para>
    ///
    /// <para>The truce is not decoration. Without it the loser's collapsed opinion of the winner
    /// re-declares the same war the following spring, wars run continuously, and neither
    /// exhaustion nor recovery ever appears in a chronicle.</para>
    /// </remarks>
    public static void MakePeace(WorldState world, War war, int year, IRng rng)
    {
        WarOutcome outcome = war.Score >= DecisiveScore
            ? WarOutcome.AggressorVictory
            : war.Score <= -DecisiveScore
                ? WarOutcome.DefenderVictory
                : WarOutcome.Stalemate;

        war.Outcome = outcome;
        war.EndYear = year;
        Campaigns.SettleWar(world, war);

        IReadOnlyList<EntityId> winners = outcome == WarOutcome.DefenderVictory
            ? war.Defenders
            : war.Attackers;

        IReadOnlyList<EntityId> losers = outcome == WarOutcome.DefenderVictory
            ? war.Attackers
            : war.Defenders;

        EntityId victor = EntityId.None;

        if (outcome != WarOutcome.Stalemate)
        {
            victor = winners[0];

            int spoils = 1 + (int)((Math.Abs(war.Score) - DecisiveScore) / ScorePerExtraRegion);
            spoils = Math.Min(spoils, MaxCededRegions);

            // The aggressor named an object rather than a province. If it prevails, the relic is
            // the ordinary term of peace; a defender that turns the war around still takes land.
            if (outcome == WarOutcome.AggressorVictory && war.Cause == CasusBelli.RelicClaim)
            {
                spoils = 0;
            }

            foreach (EntityId loserId in losers)
            {
                Civilization loser = world.Civilizations[loserId];
                if (!loser.IsActive) continue;

                if (Vassalage.SwearsAfter(world, war, winners, loser, spoils, year)) continue;

                Civilization? taker = NearestVictor(world, winners, loser);
                if (taker is null) continue;

                foreach (Region region in Spoils(world, war, taker, loser, spoils))
                {
                    Realms.Cede(world, region, loser, taker, year, war);
                }
            }

            if (outcome == WarOutcome.AggressorVictory
                && war.Cause == CasusBelli.RelicClaim
                && !war.ClaimedRelicId.IsNone
                && world.Artifacts.Contains(war.ClaimedRelicId))
            {
                Treasures.Claim(
                    world,
                    world.Artifacts[war.ClaimedRelicId],
                    world.Civilizations[war.AggressorId],
                    war,
                    year);
            }
        }

        // After the cessions, because the cessions are what decide which occupations were made
        // permanent. A garrison whose treaty gave it the province stays as the owner; every other
        // garrison in this war marches home, which is the half of a conquest the engine used to
        // leave standing for ever.
        ResolveOccupations(world, war, year);

        Settle(world, war, winners, losers, outcome, year, rng);

        var data = Chronicle.Data(
            ("outcome", outcome == WarOutcome.Stalemate ? "with neither side prevailing" : "in victory"),
            ("battles", war.BattleIds.Count.ToString(CultureInfo.InvariantCulture)),
            ("dead", (war.AttackerLosses + war.DefenderLosses).ToString(CultureInfo.InvariantCulture)));

        int span = year - war.StartYear;
        if (span > 0) data["years"] = Chronicle.Years(span);

        world.Chronicle.Record(
            year,
            EventKind.WarEnded,
            war.Id,
            obj: victor,
            extra: Belligerents(world, war),
            data: data);

        // Checked after the peace is written so the chronicle reads in the order it happened: the
        // treaty, and then the realm it finished.
        foreach (EntityId loserId in losers)
        {
            Civilization loser = world.Civilizations[loserId];

            if (loser.IsActive && Realms.IsFinished(world, loser))
            {
                Realms.Fall(world, loser, year, "its last holdings taken in war", victor);
            }
        }
    }

    /// <summary>
    /// Hands back every town this war's armies were holding, except the ones the peace gave them.
    /// </summary>
    /// <remarks>
    /// <para>Whether an occupation was confirmed is read from the settlement rather than tracked
    /// through the peace: <see cref="Realms.Cede"/> has already moved the towns of a ceded region
    /// to the taker, so a place whose owner is now its occupier is one the treaty granted, and
    /// everything else is a garrison with no title to be there. Deriving it means the two cannot
    /// disagree, which a parallel list of "what we decided to keep" eventually would.</para>
    ///
    /// <para>Scoped to this war's belligerents. A town held by a third realm out of a different war
    /// running at the same time is not this treaty's to give back, and a world with two wars in it
    /// would otherwise end both of them every time either one finished.</para>
    /// </remarks>
    private static void ResolveOccupations(WorldState world, War war, int year)
    {
        foreach (Settlement held in world.Settlements)
        {
            if (!held.IsOccupied || !war.Involves(held.OccupierId)) continue;

            EndOccupation(world, held, year, ceded: held.CivilizationId == held.OccupierId);
        }
    }

    /// <summary>Truces on every cross-pair, and the grudge the losers carry away.</summary>
    /// <remarks>
    /// The loser's opinion falls twice as far as the winner's. That asymmetry is the entire reason
    /// <see cref="Civilization.Relations"/> is directed rather than shared, and it is what produces
    /// a war of revanche a generation later instead of a permanent stalemate at the same border.
    /// </remarks>
    private static void Settle(
        WorldState world,
        War war,
        IReadOnlyList<EntityId> winners,
        IReadOnlyList<EntityId> losers,
        WarOutcome outcome,
        int year,
        IRng rng)
    {
        int truceEnds = year + rng.NextInt(12, 26);

        foreach (EntityId winnerId in winners)
        {
            Civilization winner = world.Civilizations[winnerId];

            foreach (EntityId loserId in losers)
            {
                Civilization loser = world.Civilizations[loserId];

                Diplomacy.SwearTruce(winner, loser, truceEnds);

                if (outcome == WarOutcome.Stalemate)
                {
                    Diplomacy.Nudge(winner, loser, -0.25);
                    Diplomacy.Nudge(loser, winner, -0.25);
                    continue;
                }

                Diplomacy.Nudge(loser, winner, -0.55);
                Diplomacy.Nudge(winner, loser, -0.20);
            }
        }
    }

    /// <summary>The member of the winning coalition standing closest to this loser.</summary>
    private static Civilization? NearestVictor(
        WorldState world, IReadOnlyList<EntityId> winners, Civilization loser)
    {
        Civilization? best = null;
        double nearest = double.PositiveInfinity;

        foreach (EntityId id in winners)
        {
            Civilization candidate = world.Civilizations[id];
            if (!candidate.IsActive) continue;

            double distance = Diplomacy.Proximity(world, candidate, loser);
            if (distance < nearest)
            {
                nearest = distance;
                best = candidate;
            }
        }

        return best;
    }

    /// <summary>
    /// What the victor takes, in the order it takes it.
    /// </summary>
    /// <remarks>
    /// Land that was fought over comes first. A treaty that hands over provinces no army ever
    /// reached is legally possible and reads as arbitrary; ceding the ground the chronicle has
    /// already named a battle after is the same list of regions the reader has been following.
    /// </remarks>
    private static List<Region> Spoils(
        WorldState world, War war, Civilization taker, Civilization loser, int count)
    {
        List<Region> front = Diplomacy.Frontline(world, taker, loser);
        if (world.History is { } history)
        {
            int all = front.RemoveAll(region => !history.MayPass(world, region, loser, taker, byRevolt: false));
            if (all > 0 && front.Count == 0) history.Prevent($"{loser.Name} losing land its history keeps");
        }

        var chosen = new List<Region>();

        foreach (EntityId battleId in war.BattleIds)
        {
            Battle battle = world.Battles[battleId];

            foreach (Region region in front)
            {
                if (region.Id != battle.RegionId || chosen.Contains(region)) continue;

                chosen.Add(region);
                break;
            }
        }

        foreach (Region region in front)
        {
            if (chosen.Count >= count) break;
            if (!chosen.Contains(region)) chosen.Add(region);
        }

        if (chosen.Count > count) chosen.RemoveRange(count, chosen.Count - count);
        return chosen;
    }

    // -----------------------------------------------------------------------
    // Casualties
    // -----------------------------------------------------------------------

    private static void TakeCasualties(
        WorldState world, IReadOnlyList<EntityId> coalition, int losses)
    {
        if (losses <= 0) return;

        int total = 0;
        foreach (EntityId id in coalition)
        {
            Civilization member = world.Civilizations[id];
            if (member.IsActive) total += member.Population;
        }

        if (total <= 0) return;

        foreach (EntityId id in coalition)
        {
            Civilization member = world.Civilizations[id];
            if (!member.IsActive || member.Population <= 0) continue;

            TakeFrom(world, member, (int)((long)losses * member.Population / total));
        }
    }

    /// <summary>Spreads a realm's dead across its settlements in proportion to their size.</summary>
    private static void TakeFrom(WorldState world, Civilization civilization, int losses)
    {
        if (losses <= 0 || civilization.Population <= 0) return;

        int population = civilization.Population;
        int taken = 0;

        foreach (Settlement settlement in world.ActiveSettlementsOf(civilization))
        {
            int share = (int)((long)losses * settlement.Population / population);
            int cost = Math.Min(share, (int)(settlement.Population * MaxSettlementLossFraction));
            if (cost <= 0) continue;

            settlement.Population -= cost;
            taken += cost;
        }

        // Kept consistent within the year. The population system recomputes it from settlements
        // next year regardless, but war reads it again before then.
        civilization.Population = Math.Max(0, civilization.Population - taken);
    }

    // -----------------------------------------------------------------------
    // Naming
    // -----------------------------------------------------------------------

    /// <summary>
    /// Names a war after what it was fought over.
    /// </summary>
    /// <remarks>
    /// Composed from names that already exist rather than drawn from a culture's language.
    /// A war is not a thing anybody names in advance: chronicles call it after the province it
    /// ruined or the succession it settled, and both are already in the export as entities the
    /// reader can follow. It also means the name reads correctly under the placeholder name
    /// generator the tests use.
    /// </remarks>
    private static string NameWar(
        WorldState world,
        Civilization aggressor,
        Civilization defender,
        CasusBelli cause,
        EntityId claimedRelicId,
        IReadOnlyList<Region> frontier)
    {
        string subject;

        if (cause == CasusBelli.RelicClaim
            && !claimedRelicId.IsNone
            && world.Artifacts.Contains(claimedRelicId))
        {
            subject = world.NameOf(claimedRelicId);
        }
        else if (cause == CasusBelli.DynasticClaim
                 && world.Dynasties.Contains(aggressor.RulingDynastyId))
        {
            subject = "the " + world.Dynasties[aggressor.RulingDynastyId].Name + " Succession";
        }
        else if (frontier.Count > 0)
        {
            subject = world.NameOf(frontier[0].Id);
        }
        else
        {
            subject = defender.Name;
        }

        string stem = "War of " + subject;
        return Ordinal(CountNamed(world.Wars, stem, static war => war.Name)) + stem;
    }

    /// <summary>
    /// "Battle of Ormsholmadal", "Second Siege of Ekallatograd".
    /// </summary>
    /// <remarks>
    /// <para>Named for the settlement when there is one, and for the region only when the ground is
    /// empty. Naming sieges after the town and field battles after the region was the first
    /// attempt, and it renames a place mid-war: a town sacked out of its tier stops qualifying as
    /// a siege, so the next engagement at the same walls appears under the region's name and the
    /// chronicle reads as though the war moved.</para>
    ///
    /// <para>The ordinal counts engagements at this <em>place</em> rather than under this exact
    /// wording, so a field battle at a town already besieged twice is the third of its name —
    /// which is how a chronicle numbers them.</para>
    /// </remarks>
    private static string NameBattle(
        WorldState world, Region field, Settlement? contested, bool isSiege)
    {
        string place = contested?.Name ?? world.NameOf(field.Id);
        string stem = (isSiege ? "Siege of " : "Battle of ") + place;

        int prior = 0;
        foreach (Battle past in world.Battles)
        {
            if (past.RegionId == field.Id) prior++;
        }

        return Ordinal(prior) + stem;
    }

    /// <summary>
    /// How many existing entities already carry this stem, ordinal prefix and all.
    /// </summary>
    /// <remarks>
    /// Matched as the whole name or as the name after an ordinal prefix, rather than as a bare
    /// suffix. Place names are generated, so one can perfectly well end with another — and a bare
    /// <c>EndsWith</c> would then number the first battle at one place after the battles fought at
    /// a differently-named one.
    /// </remarks>
    private static int CountNamed<T>(IReadOnlyList<T> table, string stem, Func<T, string> nameOf)
        where T : class
    {
        int count = 0;
        foreach (T item in table)
        {
            string name = nameOf(item);

            if (string.Equals(name, stem, StringComparison.Ordinal)
                || name.EndsWith(" " + stem, StringComparison.Ordinal))
            {
                count++;
            }
        }

        return count;
    }

    private static readonly string[] Ordinals =
    {
        string.Empty, "Second ", "Third ", "Fourth ", "Fifth ",
        "Sixth ", "Seventh ", "Eighth ", "Ninth ", "Tenth ",
    };

    /// <summary>
    /// "", "Second ", "Third " — and a numeral once a place has been fought over eleven times.
    /// </summary>
    /// <remarks>
    /// The numeric fallback exists because an eight-hundred-year run does produce a frontier
    /// contested a dozen times, and a missing case there would be an index out of range in the
    /// one run nobody re-checks.
    /// </remarks>
    private static string Ordinal(int prior)
    {
        if (prior <= 0) return string.Empty;
        if (prior < Ordinals.Length) return Ordinals[prior];

        int n = prior + 1;
        string suffix = (n % 100) is >= 11 and <= 13
            ? "th"
            : (n % 10) switch { 1 => "st", 2 => "nd", 3 => "rd", _ => "th" };

        return n.ToString(CultureInfo.InvariantCulture) + suffix + " ";
    }

    private static DetMap<string, string> SiegeData(
        WorldState world, Battle battle, int duration, int year)
    {
        var data = Chronicle.Data(("days", duration.ToString(CultureInfo.InvariantCulture)));
        Seasons.Note(data, world, battle.SettlementId, year);
        return data;
    }

    /// <summary>
    /// How the numbers stood, when they stood far enough apart to be worth a clause.
    /// </summary>
    internal static string? Odds(int victorStrength, int loserStrength)
    {
        if (victorStrength <= 0 || loserStrength <= 0) return null;
        if (victorStrength * 5 < loserStrength * 4) return "though outnumbered";
        if (victorStrength >= loserStrength * 2) return "by weight of numbers";
        return null;
    }

    public static string CauseLabel(CasusBelli cause) => cause switch
    {
        CasusBelli.BorderDispute => "over the frontier",
        CasusBelli.Conquest => "in naked conquest",
        CasusBelli.DynasticClaim => "pressing a claim through marriage",
        CasusBelli.Revanche => "to retake what had been lost",
        CasusBelli.RelicClaim => "to seize a sacred relic",
        CasusBelli.ReligiousWar => "in a war of faith",
        CasusBelli.Homage => "over tribute that was no longer paid",
        _ => "for reasons the record does not give",
    };

    private static string DeclarationCause(WorldState world, War war)
    {
        if (war.Cause == CasusBelli.RelicClaim
            && !war.ClaimedRelicId.IsNone
            && world.Artifacts.Contains(war.ClaimedRelicId))
        {
            return "to claim " + world.NameOf(war.ClaimedRelicId);
        }

        return CauseLabel(war.Cause);
    }

    private static EntityId[]? CauseReferences(
        EntityId claimedRelicId, EntityId aggressorReligionId, EntityId defenderReligionId)
    {
        var references = new List<EntityId>(3);

        if (!claimedRelicId.IsNone) references.Add(claimedRelicId);
        if (!aggressorReligionId.IsNone) references.Add(aggressorReligionId);
        if (!defenderReligionId.IsNone) references.Add(defenderReligionId);

        return references.Count == 0 ? null : references.ToArray();
    }

    public static string OutcomeLabel(WarOutcome outcome) => outcome switch
    {
        WarOutcome.AggressorVictory => "won by the aggressor",
        WarOutcome.DefenderVictory => "won by the defender",
        WarOutcome.Stalemate => "fought to exhaustion",
        _ => "still being fought",
    };

    /// <summary>
    /// What a sacking cost, and who was standing over it.
    /// </summary>
    /// <remarks>
    /// The commander is the attacker's, whatever the sack's arithmetic: a town is put to the sack
    /// by the army that took it, and that army's leader is the one the record has to name. They are
    /// already among the event's references through <see cref="Sacked"/>'s battle, so this adds a
    /// name to the sentence rather than a fact to the log.
    /// </remarks>
    private static DetMap<string, string> Sacking(WorldState world, Battle battle, int lost)
    {
        var data = Chronicle.Data(("lost", lost.ToString(CultureInfo.InvariantCulture)));
        world.NamePerson(data, "captain", battle.AttackerCommanderId);
        return data;
    }

    private static EntityId[] Participants(War war, Battle battle)
    {
        IReadOnlyList<EntityId> witnesses = Campaigns.Witnesses(battle);
        var ids = new List<EntityId>(3 + witnesses.Count)
        {
            war.Id,
            battle.AttackerId,
            battle.DefenderId,
        };

        foreach (EntityId id in witnesses)
        {
            if (!ids.Contains(id)) ids.Add(id);
        }

        return ids.ToArray();
    }

    private static EntityId[] Belligerents(WorldState world, War war)
    {
        var ids = new List<EntityId>(war.Attackers.Count + war.Defenders.Count);
        ids.AddRange(war.Attackers);
        ids.AddRange(war.Defenders);

        foreach (EntityId rulerId in Campaigns.RulersOf(world, war))
        {
            if (!ids.Contains(rulerId)) ids.Add(rulerId);
        }

        return ids.ToArray();
    }
}
