using System.Globalization;
using HistoryEngine.Core;
using HistoryEngine.Entities;

namespace HistoryEngine.World;

/// <summary>Writes a commander's part in a war as somebody of their world could have written it (#425).</summary>
/// <remarks>
/// <para><b>One basis for every account.</b> Memory, books or hearsay, as for a life (<see cref="WrittenLives"/>).
/// It decides how round the numbers are and how easily a year slips.</para>
///
/// <para><b>A war has two sides, and the town stands on one of them.</b> A writer who takes the side of their
/// realm blames the enemy for the war and counts more enemies than there were. A learned one does so less.</para>
///
/// <para><b>Only what somebody there could know.</b> Nothing later than the book, and round numbers once an army
/// is too large to have been counted.</para>
/// </remarks>
internal static class WrittenWars
{
    /// <summary>Engagements told one by one. The rest are in the total.</summary>
    private const int EngagementsTold = 3;

    /// <summary>One engagement as the book has it. The years and the numbers are the ones told.</summary>
    private sealed record Telling(Battle Battle, EntityId EnemyId, bool Won, int Year, int Men, int Enemies, int Dead);

    public static TomeContents Compose(
        WorldState world,
        Settlement town,
        Civilization realm,
        Figure commander,
        War war,
        IReadOnlyList<Battle> battles,
        int year,
        IRng rng,
        double learning,
        BookHands hands)
    {
        IRng account = rng.Fork("campaign");
        List<Artifact> works = WrittenLives.WorksNaming(world, town, commander.Id, year);
        bool fought = hands.Writer is { } writer && Fought(writer, war, year);
        LifeBasis basis = fought ? LifeBasis.Witness : WrittenLives.Basis(commander, year, hands, works);
        bool own = hands.Writer?.Id == commander.Id;
        Pronouns p = own ? Pronouns.Own : Pronouns.Of(commander);
        bool loyal = TakesASide(account, war, realm, learning, own);
        var slips = new List<TomeSlip>();

        var told = new List<Telling>();
        for (int i = 0; i < battles.Count; i++)
        {
            told.Add(Tell(i, account.Fork("battle", i), i == 0 ? war.StartYear : told[i - 1].Year));
        }

        var sections = new List<TomeSection>
        {
            TheWar().Under("The war"),
            Service().Under("Service"),
            Engagements().Under("Recorded engagements"),
            Aftermath().Under("Aftermath"),
            (fought && !own
                ? Fighter(hands.Writer!)
                : WrittenLives.Closing(world, town, commander, year, hands, basis, works, "part in this war")).Under("How this is known"),
        };

        return new TomeContents(TomeContentKind.Campaign, commander.Id, war.Id, sections, year)
        {
            Basis = basis,
            Slips = slips,
        };

        Telling Tell(int at, IRng memory, int previous)
        {
            Battle battle = battles[at];

            // Only what the book says can be wrong in it. Of the battles it does not describe, it gives the last year.
            bool described = at < EngagementsTold;
            bool dated = described || at == battles.Count - 1;
            bool attacked = battle.AttackerCommanderId == commander.Id;
            int age = year - battle.Year;
            int men = attacked ? battle.AttackerStrength : battle.DefenderStrength;
            int enemies = attacked ? battle.DefenderStrength : battle.AttackerStrength;
            int dead = attacked ? battle.AttackerLosses : battle.DefenderLosses;

            int when = battle.Year;
            if (WrittenLives.Errs(memory, basis, learning, age))
            {
                when = WrittenLives.Moved(memory, battle.Year, basis, war.StartYear, Math.Min(year, war.EndYear ?? year));
            }

            // The battles stay in the order they were fought, so one moved late carries the next with it.
            when = Math.Max(when, previous);
            if (dated && when != battle.Year) slips.Add(new TomeSlip(TomeSlipKind.Year, WrittenLives.CauseOf(basis), battle.Id));

            IRng count = memory.Fork("count");
            if (WrittenLives.Errs(count, basis, learning, age))
            {
                double grown = count.NextDouble(1.2, 1.8);
                men = (int)(men * grown);
                enemies = (int)(enemies * grown);
                if (described) slips.Add(new TomeSlip(TomeSlipKind.Number, WrittenLives.CauseOf(basis), battle.Id));
            }

            if (loyal)
            {
                enemies = (int)(enemies * memory.Fork("enemies").NextDouble(1.3, 2.0));
                if (described && world.Civilizations.Contains(attacked ? battle.DefenderId : battle.AttackerId))
                {
                    slips.Add(new TomeSlip(TomeSlipKind.Number, TomeSlipCause.Loyalty, battle.Id));
                }
            }

            return new Telling(
                battle,
                attacked ? battle.DefenderId : battle.AttackerId,
                battle.VictorId == (attacked ? battle.AttackerId : battle.DefenderId),
                when,
                men,
                enemies,
                dead);
        }

        WrittenLives.Passage TheWar()
        {
            Telling first = told[0];
            EntityId side = SideOf(first.Battle, commander.Id);
            var text = new WrittenLives.Passage(commander.Id, side, war.Id, first.Battle.Id);
            text.Say(
                "The " + war.Name + " began in " + Number(war.StartYear) + ", " + Warfare.CauseLabel(war.Cause) + ".");

            EntityId blamed = war.AggressorId;
            if (loyal && war.IsAttacker(realm.Id))
            {
                blamed = war.DefenderId;
                slips.Add(new TomeSlip(TomeSlipKind.Culprit, TomeSlipCause.Loyalty, war.Id));
            }

            if (world.Civilizations.Contains(blamed))
            {
                text.Say("It was " + world.NameOf(blamed) + " that began it.", blamed);
            }

            text.Say(
                (own ? "I, " + commander.FullName + "," : commander.FullName) + " first took the field for "
                    + world.NameOf(side) + " at the " + first.Battle.Name + " in " + Number(first.Year) + ".");
            return text;
        }

        WrittenLives.Passage Service()
        {
            var text = new WrittenLives.Passage(
                new[] { commander.Id, war.Id }.Concat(told.Select(one => one.Battle.Id)).ToArray());
            int won = told.Count(one => one.Won);
            string when = told[0].Year == told[^1].Year
                ? " in " + Number(told[0].Year)
                : " between " + Number(told[0].Year) + " and " + Number(told[^1].Year);
            text.Say(
                p.Subject + " commanded " + Tomes.Count(told.Count, "engagement", "engagements") + when + ": "
                    + Tomes.Count(won, "victory", "victories") + " and "
                    + Tomes.Count(told.Count - won, "defeat", "defeats") + ".");
            int dead = told.Sum(one => one.Dead);
            text.Say(dead switch
            {
                0 => "No soldier under " + p.His + " command was lost.",
                1 => "1 soldier under " + p.His + " command was lost.",
                _ => Tomes.Capital(About(dead, basis)) + " soldiers under " + p.His + " command were lost.",
            });
            return text;
        }

        WrittenLives.Passage Engagements()
        {
            var text = new WrittenLives.Passage(commander.Id, war.Id);
            foreach (Telling one in told.Take(EngagementsTold))
            {
                bool named = world.Civilizations.Contains(one.EnemyId);
                text.Say(
                    "At the " + one.Battle.Name + " in " + Number(one.Year) + ", " + p.He + " led "
                        + About(one.Men, basis)
                        + (named
                            ? " against " + About(one.Enemies, basis) + " of " + world.NameOf(one.EnemyId)
                            : string.Empty) + ".",
                    one.Battle.Id, one.Battle.RegionId, one.Battle.SettlementId, named ? one.EnemyId : EntityId.None);
                text.Say(
                    p.Subject + (one.Won ? " prevailed" : " was defeated") + ", and lost "
                        + (one.Dead == 0 ? "none" : About(one.Dead, basis)) + " of " + p.His + " own.");
                if (one.Battle.Sacked) text.Say("The settlement was sacked.");
            }

            return text;
        }

        WrittenLives.Passage Aftermath()
        {
            var text = new WrittenLives.Passage(war.Id);
            if (war.EndYear is not int end || end > year)
            {
                text.Say("The outcome was still unsettled when this account was written in " + Number(year) + ".");
                return text;
            }

            // The side is named and not called the aggressor: the two courts do not agree on who that was.
            EntityId winner = war.Outcome switch
            {
                WarOutcome.AggressorVictory => war.AggressorId,
                WarOutcome.DefenderVictory => war.DefenderId,
                _ => EntityId.None,
            };
            text.Say(
                "The war ended in " + Number(end) + ", "
                    + (winner.IsNone ? Warfare.OutcomeLabel(war.Outcome) : "won by " + world.NameOf(winner)) + ".",
                winner);

            EntityId side = SideOf(told[0].Battle, commander.Id);
            bool attackers = war.IsAttacker(side);
            int ours = attackers ? war.AttackerLosses : war.DefenderLosses;
            int theirs = attackers ? war.DefenderLosses : war.AttackerLosses;
            if (loyal && theirs > 0)
            {
                theirs = (int)(theirs * account.Fork("dead").NextDouble(1.3, 2.0));
                slips.Add(new TomeSlip(TomeSlipKind.Number, TomeSlipCause.Loyalty, war.Id));
            }

            text.Say(
                "The side of " + world.NameOf(side) + " lost " + About(ours, basis) + " people, and the other side "
                    + About(theirs, basis) + ".",
                side);
            text.Say(
                war.CededRegionIds.Count == 0
                    ? "No land changed hands."
                    : "The peace moved " + Tomes.Count(war.CededRegionIds.Count, "region", "regions") + ".",
                war.CededRegionIds);
            return text;
        }

        WrittenLives.Passage Fighter(Figure soldier)
        {
            var text = new WrittenLives.Passage(commander.Id, town.Id, soldier.Id);
            text.Say(
                "The writer, " + soldier.FullName + ", fought in this war and wrote from memory, at " + town.Name + ".");
            return text;
        }
    }

    /// <summary>
    /// Whether the book is written for a side. Nobody writes so in a town whose realm was not in the war.
    /// </summary>
    private static bool TakesASide(IRng account, War war, Civilization realm, double learning, bool own)
    {
        if (!war.Involves(realm.Id)) return false;
        return account.Fork("loyalty").Chance(DetMath.Clamp01((own ? 0.75 : 0.60) - (learning * 0.35)));
    }

    /// <summary>Whether somebody stood in one of its battles by this year.</summary>
    private static bool Fought(Figure figure, War war, int year) => figure.Campaigns.Exists(service =>
        service.WarId == war.Id && !service.BattleId.IsNone && service.Year <= year && service.Role != CampaignRole.Ruled);

    private static EntityId SideOf(Battle battle, EntityId commander) =>
        battle.AttackerCommanderId == commander ? battle.AttackerId : battle.DefenderId;

    /// <summary>A number as somebody would give it: two figures from memory or a book, one from talk.</summary>
    internal static string About(int value, LifeBasis basis)
    {
        int step = 1;
        int kept = basis == LifeBasis.Hearsay ? 10 : 100;
        while (value / step >= kept) step *= 10;

        int round = (value + (step / 2)) / step * step;
        string text = round.ToString("N0", CultureInfo.InvariantCulture);
        return step == 1 ? text : "about " + text;
    }

    private static string Number(int value) => value.ToString(CultureInfo.InvariantCulture);
}
