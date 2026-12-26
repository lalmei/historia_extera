using System.Globalization;
using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Events;

namespace HistoryEngine.World;

/// <content>What in a history somebody would have put on paper, and who.</content>
internal static partial class Papers
{
    /// <summary>What each sort of town sells, for the accounts. The first few are taken.</summary>
    internal static readonly (SettlementSpecialization Of, string[] Goods)[] Wares =
    {
        (SettlementSpecialization.None, new[] { "Honey", "Firewood", "Baskets" }),
        (SettlementSpecialization.Farming, new[] { "Grain", "Flax", "Cheese", "Apples" }),
        (SettlementSpecialization.Pastoral, new[] { "Wool", "Hides", "Tallow" }),
        (SettlementSpecialization.Fishing, new[] { "SaltFish", "LampOil", "Rope" }),
        (SettlementSpecialization.Mining, new[] { "IronBars", "Copper", "Whetstones" }),
        (SettlementSpecialization.Trade, new[] { "Cloth", "Pepper", "Needles", "Salt" }),
        (SettlementSpecialization.Crafts, new[] { "Pots", "Knives", "Leather", "Buckets" }),
        (SettlementSpecialization.Shrine, new[] { "Candles", "Beads", "Wax" }),
        (SettlementSpecialization.Military, new[] { "Straps", "Boots", "Nails" }),
    };

    private static void Gather(WorldState world, PaperFacts facts, List<Seed> seeds)
    {
        IReadOnlyList<HistoryEvent> events = world.Chronicle.Events;
        var later = new DetMap<int, List<HistoryEvent>>();
        foreach (HistoryEvent entry in events)
        {
            switch (entry.Kind)
            {
                case EventKind.WarDeclared or EventKind.WarEnded or EventKind.AllianceFormed or EventKind.AllianceBroken or EventKind.RegionCeded
                    or EventKind.SettlementRestored or EventKind.HomageSworn or EventKind.RevoltBroke or EventKind.PlagueEnded or EventKind.HeresyArose
                    or EventKind.HeresyForbidden or EventKind.HeresyTried or EventKind.HeresyAccepted or EventKind.HeresyEnded or EventKind.ArtifactFound
                    or EventKind.ArtifactRecovered or EventKind.CoinReformed or EventKind.ConspiracyExposed or EventKind.ConspiracyAttempted or EventKind.RulerDeposed
                    or EventKind.JourneyWaylaid or EventKind.OfficeRevoked or EventKind.DisputeOpened:
                    if (!later.TryGetValue((int)entry.Kind, out List<HistoryEvent>? list)) later[(int)entry.Kind] = list = new List<HistoryEvent>();
                    list!.Add(entry);
                    break;
            }
        }

        foreach (HistoryEvent entry in events) FromEvent(entry);
        foreach (Battle battle in world.Battles) FromBattle(battle);
        foreach (Figure figure in world.Figures) FromLife(figure);

        IReadOnlyList<HistoryEvent> All(EventKind kind) => later.TryGetValue((int)kind, out List<HistoryEvent>? list) ? list! : Array.Empty<HistoryEvent>();

        HistoryEvent? Next(EventKind kind, HistoryEvent from, Func<HistoryEvent, bool> like) =>
            All(kind).FirstOrDefault(one => one.Id > from.Id && like(one));

        IRng Dice(string of, int id) => world.Root.Fork("papers").Fork(of, id);

        int After(HistoryEvent entry, int least, int most)
        {
            int last = world.Config.Calendar.DaysPerYear - 1;
            int day = entry.Day == 0 ? Dice("day", entry.Id).NextInt(20, last - 40) : entry.Day + Dice("day", entry.Id).NextInt(least, most);
            return Math.Min(last, day);
        }

        void Seeded(string name, HistoryEvent entry, EntityId realm, double weight, Func<Draft[]?> make) =>
            seeds.Add(new Seed(name, entry.Year, realm, weight, make));

        static int Count(HistoryEvent entry, string key)
        {
            string text = entry.DataValue(key) ?? string.Empty;
            if (text.StartsWith("one ", StringComparison.Ordinal)) return 1;
            string digits = new(text.TakeWhile(letter => char.IsDigit(letter) || letter == ',').Where(char.IsDigit).ToArray());
            return int.TryParse(digits, NumberStyles.Integer, CultureInfo.InvariantCulture, out int n) ? n : 0;
        }

        static int Round(double value) => value >= 1000 ? (int)(value / 100) * 100 : value >= 100 ? (int)(value / 10) * 10 : Math.Max(1, (int)value);

        // A number as its author gives it: less than it was, more than it was, or as it was.
        void Tell(Draft draft, int dead, double least, double most, int id)
        {
            double by = Dice("told", id).NextDouble(least, most);
            int told = dead < 6 ? dead : Round(dead * by);
            draft.Slight = dead < 3;
            draft.Numbers["told"] = Math.Max(1, told);
            draft.Numbers["dead"] = dead;
            if (told < dead) draft.Bends.Add("FewerDead");
            else if (told > dead * 1.1) draft.Bends.Add("MoreDead");
        }

        void Left(Draft draft, EntityId town)
        {
            if (world.Settlements[town].AbandonedYear is not int left || left - draft.Year > 45 || world.Settlements[town].EndedWithWorld) return;
            draft.Bends.Add("TownLeft");
            draft.Names["town"] = town;
            draft.Numbers["years"] = left - draft.Year;
        }

        // To the ruler, or to the council of the capital where the ruler is the one who writes.
        EntityId Above(EntityId realm, Figure author, int year)
        {
            if (facts.Ruler(realm, year) is ({ } ruler, _) && ruler.Id != author.Id) return ruler.Id;
            return facts.Capital(realm, year);
        }

        void FromEvent(HistoryEvent entry)
        {
            int year = entry.Year;
            switch (entry.Kind)
            {
                case EventKind.WarDeclared when world.Wars.Contains(entry.Location):
                    War begun = world.Wars[entry.Location];
                    Seeded("Letter.Defiance", entry, entry.Subject, begun.AttackerLosses + begun.DefenderLosses, () => Defiance(entry, begun));
                    break;
                case EventKind.WarEnded when world.Wars.Contains(entry.Subject):
                    War ended = world.Wars[entry.Subject];
                    Seeded("Treaty.Peace", entry, ended.DefenderId, 500 + ended.AttackerLosses + ended.DefenderLosses, () => Peace(entry, ended));
                    break;
                case EventKind.AllianceFormed: Seeded("Treaty.Alliance", entry, entry.Subject, 1, () => Alliance(entry)); break;
                case EventKind.AllianceBroken: Seeded("Letter.Break", entry, entry.Object, Count(entry, "years"), () => Break(entry)); break;
                case EventKind.RevoltCrushed: Seeded("Report.Revolt", entry, entry.Object, Count(entry, "lost"), () => Revolt(entry)); break;
                case EventKind.PlagueBegan or EventKind.PlagueSpread when Count(entry, "lost") >= 30:
                    EntityId sick = facts.RealmOf(entry.Subject, year);
                    Seeded("Report.Plague", entry, sick, Count(entry, "lost"), () => PlagueReport(entry, sick));
                    Seeded("Notice.Plague", entry, sick, Count(entry, "lost"), () => PlagueNotice(entry, sick));
                    break;
                case EventKind.SettlementFamine when Count(entry, "lost") >= 20: Ask("Petition.Famine", "Famine", entry, entry.Subject, entry.Object, Count(entry, "lost")); break;
                case EventKind.MineWorkedOut or EventKind.SeamGaveOut: Ask("Petition.Mine", "Mine", entry, entry.Subject, entry.Object, Count(entry, "years")); break;
                case EventKind.SettlementSacked:
                    Ask("Petition.Sacked", "Sacked", entry, entry.Subject, entry.Extra is { Count: > 2 } sides ? sides[2] : entry.Object, Count(entry, "lost"));
                    break;
                case EventKind.TradeRouteDeclined or EventKind.TradeRouteClosed when entry.Object.Kind == EntityKind.Settlement && entry.Location.Kind == EntityKind.Settlement:
                    if (entry.DataValue("cause")?.Contains("abandoned", StringComparison.Ordinal) == true) break;
                    Ask("Petition.Road", "Road", entry, entry.Object, facts.RealmOf(entry.Object, year), entry.Kind == EventKind.TradeRouteClosed ? 2 : 1);
                    break;
                case EventKind.TownBurned: Ask("Petition.Fire", "Fire", entry, entry.Subject, entry.Location, Count(entry, "lost")); break;
                case EventKind.FigureDied when Grieves(entry): Seeded("Letter.Grief", entry, world.Figures[entry.Subject].CivilizationId, Rank(world.Figures[entry.Subject]), () => Grief(entry)); break;
                case EventKind.OfficeRevoked: Seeded("Letter.Protest", entry, entry.Object, 1, () => Protest(entry)); break;
                case EventKind.OfficePassedOver: Seeded("Letter.Passed", entry, world.Figures[entry.Subject].CivilizationId, 1, () => Passed(entry)); break;
                case EventKind.HeresyArose when entry.Object.Kind == EntityKind.Figure: Seeded("Letter.Heretic", entry, facts.RealmOf(entry.Location, year), 2, () => Heretic(entry)); break;
                case EventKind.HeresyTried: Seeded("Trial.Heresy", entry, entry.Subject, Count(entry, "dead"), () => Tried(entry) is { } trial ? new[] { trial } : null); break;
                case EventKind.HeresyForbidden: Seeded("Notice.Forbidden", entry, entry.Subject, 1, () => Forbidden(entry)); break;
                case EventKind.WorkRaised when entry.Subject.Kind == EntityKind.Figure: Seeded("Letter.Mason", entry, facts.RealmOf(entry.Location, year), 1, () => MasonLetter(entry)); break;
                case EventKind.HouseOfLettersLost: Seeded("Letter.Keeper", entry, facts.RealmOf(entry.Location, year), Count(entry, "lost"), () => Keeper(entry)); break;
                case EventKind.SkyClaimMade: Seeded("Letter.Sky", entry, entry.Object, 1, () => Sky(entry)); break;
                case EventKind.AffinityDeepened when entry.DataValue("act") == "lent money to":
                    Seeded("Letter.Debt", entry, world.Figures[entry.Subject].CivilizationId, 1, () => Debt(entry));
                    break;
                case EventKind.DisputeEscalated when entry.DataValue("act") == "laid a charge against":
                    Seeded("Trial.Charge", entry, facts.RealmOf(entry.Location, year), 1, () => Charge(entry));
                    break;
                case EventKind.JourneyWaylaid when world.Settlements.Contains(entry.Location):
                    if (world.Figures[entry.Subject].DeathYear == year) Seeded("Notice.Missing", entry, world.Figures[entry.Subject].CivilizationId, 1, () => Missing(entry));
                    else if (Robbery(entry)) Seeded("Notice.Robbers", entry, facts.RealmOf(entry.Location, year), 1, () => Robbers(entry));
                    break;
                case EventKind.ArtifactLost when entry.DataValue("cause") != "abandoned with the town": Seeded("Notice.Lost", entry, facts.RealmOf(entry.Location, year), 1, () => LostThing(entry)); break;
                case EventKind.CoinDebased: Seeded("Notice.Coin", entry, entry.Subject, 1, () => Coin(entry)); break;
                case EventKind.WaterSickened: Seeded("Notice.Water", entry, entry.Location, Count(entry, "lost"), () => Water(entry)); break;
            }
        }

        // ------------------------------------------------------------------- between realms

        Draft[]? Defiance(HistoryEvent entry, War war)
        {
            if (facts.Ruler(entry.Subject, entry.Year) is not ({ } one, _) || facts.Ruler(entry.Object, entry.Year) is not ({ } other, _)) return null;
            EntityId seat = facts.Capital(entry.Subject, entry.Year), theirs = facts.Capital(entry.Object, entry.Year);
            if (seat.IsNone || theirs.IsNone) return null;
            int day = Dice("day", entry.Id).NextInt(4, 40);
            var first = new Draft("Letter.Defiance", entry.Year, day, one.Id, other.Id, seat, entry.Id) { Realm = entry.Subject };
            var answer = new Draft("Letter.Defied", entry.Year, day + Dice("answer", entry.Id).NextInt(12, 40), other.Id, one.Id, theirs, entry.Id) { Realm = entry.Object };
            string cause = war.Cause switch
            {
                CasusBelli.DynasticClaim => "Throne",
                CasusBelli.Revanche => "Revanche",
                CasusBelli.RelicClaim when !war.ClaimedRelicId.IsNone => "Relic",
                CasusBelli.ReligiousWar => "Faith",
                CasusBelli.Conquest => "Take",
                CasusBelli.Homage => "Homage",
                _ => "Border",
            };
            foreach (Draft draft in new[] { first, answer })
            {
                bool attacks = draft == first;
                draft.Names["realm"] = attacks ? entry.Subject : entry.Object;
                draft.Names["toRealm"] = attacks ? entry.Object : entry.Subject;
                draft.Names["war"] = war.Id;
                if (cause == "Relic") draft.Names["relic"] = war.ClaimedRelicId;
                draft.Tag(true, cause);
                draft.Tag(world.Settlements[draft.Place].PeakPopulation < 4000, "Few");
                draft.Bends.Add(cause == "Take" && attacks ? "WarTaking" : "WarCause");
                draft.Words["casus"] = cause;
                if (war.EndYear is not int end) continue;
                draft.Numbers["years"] = Math.Max(1, end - entry.Year);
                draft.Numbers["dead"] = war.AttackerLosses + war.DefenderLosses;
                draft.Bends.Add(war.Outcome == WarOutcome.Stalemate ? "WarEven" : (war.Outcome == WarOutcome.AggressorVictory) == attacks ? "WarWon" : "WarLost");
            }

            return new[] { first, answer };
        }

        Draft[]? Peace(HistoryEvent entry, War war)
        {
            bool even = war.Outcome == WarOutcome.Stalemate;
            EntityId winner = war.Outcome == WarOutcome.DefenderVictory ? war.DefenderId : war.AggressorId;
            EntityId loser = winner == war.AggressorId ? war.DefenderId : war.AggressorId;
            if (facts.Ruler(winner, entry.Year) is not ({ } one, _) || facts.Ruler(loser, entry.Year) is not ({ } other, _)) return null;
            EntityId seat = facts.Capital(winner, entry.Year);
            if (seat.IsNone) return null;
            var treaty = new Draft("Treaty.Peace", entry.Year, After(entry, 3, 30), one.Id, other.Id, seat, entry.Id) { Realm = winner, SentTo = seat };
            treaty.Names["realm"] = winner;
            treaty.Names["toRealm"] = loser;
            treaty.Names["war"] = war.Id;
            treaty.Tag(even, "Even");
            List<HistoryEvent> ceded = All(EventKind.RegionCeded).Where(land => land.Year == entry.Year && land.Extra?.Contains(war.Id) == true && land.Object == winner).ToList();
            for (int i = 0; i < ceded.Count && i < 2; i++)
            {
                treaty.Names[i == 0 ? "land" : "land2"] = ceded[i].Subject;
                treaty.Tag(true, i == 0 ? "Ceded" : "Ceded2");
                treaty.Events.Add(ceded[i].Id);
            }

            HistoryEvent? back = All(EventKind.SettlementRestored).FirstOrDefault(town => town.Year == entry.Year && town.Day == entry.Day
                && (town.Location == winner || town.Location == loser) && (town.Object == winner || town.Object == loser));
            if (back is not null)
            {
                treaty.Names["back"] = back.Subject;
                treaty.Names["owner"] = back.Location;
                treaty.Tag(true, "Back");
                treaty.Events.Add(back.Id);
            }

            if (All(EventKind.HomageSworn).FirstOrDefault(sworn => sworn.Year == entry.Year && sworn.Extra?.Contains(war.Id) == true && sworn.Subject == loser) is { } homage)
            {
                treaty.Tag(true, "Homage");
                treaty.Events.Add(homage.Id);
            }

            // The realms keep only their last truce, so an older peace says nothing of its length.
            int truce = world.Civilizations[winner].Truces.GetOrDefault(loser, 0) - entry.Year;
            if (truce is >= 12 and < 26)
            {
                treaty.Tag(true, "Truce");
                treaty.Numbers["truce"] = truce;
            }

            treaty.Numbers["dead"] = war.AttackerLosses + war.DefenderLosses;
            treaty.Bends.Add("PeaceDead");
            HistoryEvent? again = Next(EventKind.WarDeclared, entry, next => world.Wars[next.Location].Involves(winner) && world.Wars[next.Location].Involves(loser)
                && world.Wars[next.Location].IsAttacker(winner) != world.Wars[next.Location].IsAttacker(loser));
            if (again is not null)
            {
                treaty.Names["next"] = again.Location;
                treaty.Numbers["years"] = again.Year - entry.Year;
                treaty.Bends.Add("PeaceBroken");
            }
            else treaty.Bends.Add("PeaceHeld");

            // The one who lost, or got nothing for it, writes home the same week.
            EntityId place = facts.Home(other, entry.Year);
            Figure? close = facts.Close(other, entry.Year).FirstOrDefault();
            if (close is null || place.IsNone) return new[] { treaty };
            var letter = new Draft("Letter.After", entry.Year, Math.Min(treaty.Day + 6, world.Config.Calendar.DaysPerYear - 1), other.Id, close.Id, place, entry.Id) { Realm = loser };
            foreach (string slot in new[] { "land", "war" })
                if (treaty.Names.TryGetValue(slot, out EntityId id)) letter.Names[slot] = id;
            letter.Names["enemy"] = winner;
            letter.Names["foe"] = one.Id;
            letter.Tag(ceded.Count > 0, "Ceded");
            letter.Tag(even, "Even");
            letter.Tag(treaty.Tags.Contains("Homage"), "Homage");
            letter.Numbers["dead"] = war.Defenders.Contains(loser) ? war.DefenderLosses : war.AttackerLosses;
            letter.Bends.Add("AfterDead");
            return new[] { treaty, letter };
        }

        Draft[]? Alliance(HistoryEvent entry)
        {
            if (facts.Ruler(entry.Subject, entry.Year) is not ({ } one, _) || facts.Ruler(entry.Object, entry.Year) is not ({ } other, _)) return null;
            EntityId seat = facts.Capital(entry.Subject, entry.Year);
            if (seat.IsNone) return null;
            var draft = new Draft("Treaty.Alliance", entry.Year, After(entry, 3, 60), one.Id, other.Id, seat, entry.Id) { Realm = entry.Subject, SentTo = seat };
            draft.Names["realm"] = entry.Subject;
            draft.Names["toRealm"] = entry.Object;
            HistoryEvent? end = Next(EventKind.AllianceBroken, entry, next => Same(next, entry));
            draft.Bends.Add(end is null ? "AllyHeld" : "AllyBroken");
            if (end is not null) draft.Numbers["years"] = end.Year - entry.Year;
            return new[] { draft };
        }

        static bool Same(HistoryEvent one, HistoryEvent other) =>
            (one.Subject == other.Subject && one.Object == other.Object) || (one.Subject == other.Object && one.Object == other.Subject);

        Draft[]? Break(HistoryEvent entry)
        {
            if (facts.Ruler(entry.Subject, entry.Year) is not ({ } one, _) || facts.Ruler(entry.Object, entry.Year) is not ({ } other, _)) return null;
            EntityId seat = facts.Capital(entry.Subject, entry.Year);
            if (seat.IsNone) return null;
            var draft = new Draft("Letter.Break", entry.Year, After(entry, 3, 60), one.Id, other.Id, seat, entry.Id) { Realm = entry.Subject };
            draft.Names["realm"] = entry.Subject;
            draft.Names["toRealm"] = entry.Object;
            draft.Numbers["years"] = Count(entry, "years");
            draft.Bends.Add("BreakYears");
            return new[] { draft };
        }

        // ------------------------------------------------------------------- those sent to do something

        void FromBattle(Battle battle)
        {
            if (battle.EndedAt is not { } end || battle.VictorId.IsNone) return;
            IReadOnlyList<HistoryEvent> told = facts.OfBattle(battle.Id);
            if (told.Count == 0) return;
            HistoryEvent entry = told[^1];
            bool attackerWon = battle.VictorId == battle.AttackerId;
            seeds.Add(new Seed("Report.Won", end.Year, battle.VictorId, battle.TotalLosses, () =>
            {
                Draft? won = Side(attackerWon), lost = Side(!attackerWon);
                return won is null ? lost is null ? null : new[] { lost } : lost is null ? new[] { won } : new[] { won, lost };
            }));
            if (battle.IsSiege) seeds.Add(new Seed("Report.Siege", battle.Year, battle.DefenderId, battle.TotalLosses, Inside));

            Draft? Side(bool attacker)
            {
                EntityId captain = attacker ? battle.AttackerCommanderId : battle.DefenderCommanderId;
                EntityId realm = attacker ? battle.AttackerId : battle.DefenderId;
                EntityId foe = attacker ? battle.DefenderCommanderId : battle.AttackerCommanderId;
                bool won = attacker == attackerWon;
                if (captain.IsNone || !PaperFacts.Lives(world.Figures[captain], end.Year)) return null;
                EntityId to = Above(realm, world.Figures[captain], end.Year);
                EntityId place = battle.SettlementId.IsNone ? facts.Capital(realm, end.Year) : battle.SettlementId;
                if (to.IsNone || place.IsNone) return null;
                if (!won && attacker && facts.Capital(realm, end.Year) is { IsNone: false } seat) place = seat;
                int last = world.Config.Calendar.DaysPerYear - 1;
                var draft = new Draft(won ? "Report.Won" : "Report.Lost", end.Year, Math.Min(last, end.Day + (won ? 3 : 9)), captain, to, place, told.Select(one => one.Id).ToArray())
                {
                    Realm = realm,
                    SentTo = facts.Capital(realm, end.Year),
                };
                int ours = attacker ? battle.AttackerStrength : battle.DefenderStrength, foes = attacker ? battle.DefenderStrength : battle.AttackerStrength;
                draft.Names["battle"] = battle.Id;
                draft.Names["enemy"] = attacker ? battle.DefenderId : battle.AttackerId;
                draft.Names["land"] = battle.RegionId;
                if (!battle.SettlementId.IsNone) draft.Names["town"] = battle.SettlementId;
                if (!foe.IsNone)
                {
                    draft.Names["foe"] = foe;
                    draft.Tag(true, "Foe");
                }

                bool carried = battle.IsSiege && attackerWon;
                draft.Tag(!battle.IsSiege, "Open");
                draft.Tag(ours < foes, won ? "Few" : "Fewer");
                draft.Tag(carried, "Took");
                draft.Tag(battle.IsSiege && !attackerWon, "Relieved");
                draft.Numbers["ours"] = ours;
                draft.Numbers["foes"] = foes;
                draft.Numbers["foesTold"] = Round(foes * Dice("foes", battle.Id.ToDiscriminator() is var d ? (int)d : 0).NextDouble(1.4, 2.2));
                if (ours < foes && !won) draft.Bends.Add("MoreFoes@Report.Lost.fact.Many");
                Tell(draft, attacker ? battle.AttackerLosses : battle.DefenderLosses, 0.35, 0.75, entry.Id);
                if (won && ours > foes * 3 / 2) draft.Bends.Add("HidOdds");
                if (battle.Sacked && won)
                {
                    HistoryEvent? sack = facts.Blows(battle.SettlementId).FirstOrDefault(blow => blow.Kind == EventKind.SettlementSacked && blow.Extra?.Contains(battle.Id) == true);
                    if (sack is not null)
                    {
                        draft.Bends.Clear();
                        draft.Bends.Add("HidSack");
                        draft.Numbers["killed"] = Count(sack, "lost");
                        draft.Events.Add(sack.Id);
                    }
                }

                return draft;
            }

            Draft[]? Inside()
            {
                int days = world.Config.Calendar.DaysPerYear * (end.Year - battle.Year) + end.Day - battle.Day;
                if (days < 40 || battle.SettlementId.IsNone) return null;
                Figure? author = facts.Holder(battle.SettlementId, OfficeKind.Governor, battle.Year)?.Who;
                if (author is null && !battle.DefenderCommanderId.IsNone && PaperFacts.Lives(world.Figures[battle.DefenderCommanderId], battle.Year)) author = world.Figures[battle.DefenderCommanderId];
                if (author is null || author.Id == battle.AttackerCommanderId) return null;
                EntityId to = Above(battle.DefenderId, author, battle.Year);
                int so = days / 2, day = battle.Day + so;
                if (to.IsNone || to == battle.SettlementId || day >= world.Config.Calendar.DaysPerYear) return null;
                var draft = new Draft("Report.Siege", battle.Year, day, author.Id, to, battle.SettlementId, told[0].Id) { Realm = battle.DefenderId, SentTo = facts.Capital(battle.DefenderId, battle.Year) };
                draft.Names["town"] = battle.SettlementId;
                draft.Names["enemy"] = battle.AttackerId;
                draft.Numbers["days"] = so;
                draft.Numbers["more"] = days - so;
                draft.Tag(true, "Needy");
                draft.Bends.Add(attackerWon ? battle.Sacked ? "SiegeSacked" : "SiegeTaken" : "SiegeHeld");
                return new[] { draft };
            }
        }

        // The governor of the town, or else whoever leads the armies of the realm.
        Figure? Charged(EntityId town, EntityId realm, int year) =>
            facts.Holder(town, OfficeKind.Governor, year)?.Who ?? facts.Holder(realm, OfficeKind.Marshal, year)?.Who;

        Draft[]? Revolt(HistoryEvent entry)
        {
            HistoryEvent? broke = All(EventKind.RevoltBroke).LastOrDefault(one => one.Id < entry.Id && one.Subject == entry.Subject && one.Year == entry.Year);
            if (broke is null) return null;
            EntityId leader = broke.Extra is { Count: > 0 } named ? named[0] : EntityId.None;
            Figure? author = Charged(entry.Subject, entry.Object, entry.Year);
            if (author?.Id == leader) author = facts.Holder(entry.Object, OfficeKind.Marshal, entry.Year)?.Who;
            if (author is null || Above(entry.Object, author, entry.Year) is not { IsNone: false } to || !facts.Stands(entry.Subject, entry.Year)) return null;
            var draft = new Draft("Report.Revolt", entry.Year, After(entry, 3, 30), author.Id, to, entry.Subject, broke.Id, entry.Id) { Realm = entry.Object, SentTo = facts.Capital(entry.Object, entry.Year) };
            draft.Names["town"] = entry.Subject;
            bool occupied = broke.DataValue("cause")?.Contains("occupation", StringComparison.Ordinal) == true;
            if (!leader.IsNone)
            {
                draft.Names["leader"] = leader;
                draft.Tag(true, "Leader");
            }

            draft.Tag(occupied, "Occupied");
            draft.Tag(leader.IsNone && !occupied, "Outside");
            draft.Tag(true, "Needy");
            draft.Words["cause"] = broke.DataValue("cause") ?? string.Empty;
            Tell(draft, Count(entry, "lost"), 0.25, 0.6, entry.Id);
            if (!occupied) draft.Bends.Add("RevoltCause");
            return new[] { draft };
        }

        void Sickness(HistoryEvent entry, Draft draft)
        {
            string name = entry.DataValue("name") ?? string.Empty;
            draft.Words["plague"] = name;
            if (Next(EventKind.PlagueEnded, entry, end => end.DataValue("name") == name) is not { } over || Count(over, "dead") <= Count(entry, "lost")) return;
            draft.Numbers["all"] = Count(over, "dead");
            draft.Numbers["until"] = over.Year;
            draft.Bends.Add(over.Year == entry.Year ? "PlagueAll" : "PlagueYears");
        }

        Draft[]? PlagueReport(HistoryEvent entry, EntityId realm)
        {
            if (facts.Holder(entry.Subject, OfficeKind.Governor, entry.Year) is not ({ } author, _)) return null;
            EntityId to = Above(realm, author, entry.Year);
            if (to.IsNone || !facts.Stands(entry.Subject, entry.Year)) return null;
            var draft = new Draft("Report.Plague", entry.Year, After(entry, 6, 40), author.Id, to, entry.Subject, entry.Id) { Realm = realm, SentTo = facts.Capital(realm, entry.Year) };
            draft.Names["town"] = entry.Subject;
            Tell(draft, Count(entry, "lost"), 0.4, 1.0, entry.Id);
            Sickness(entry, draft);
            return new[] { draft };
        }

        Draft[]? PlagueNotice(HistoryEvent entry, EntityId realm)
        {
            if (!facts.Stands(entry.Subject, entry.Year)) return null;
            var draft = new Draft("Notice.Plague", entry.Year, After(entry, 4, 20), entry.Subject, EntityId.None, entry.Subject, entry.Id) { Realm = realm };
            draft.Numbers["dead"] = Count(entry, "lost");
            draft.Bends.Add("NoticeDead");
            Sickness(entry, draft);
            return new[] { draft };
        }

        // ------------------------------------------------------------------- what towns ask

        void Ask(string name, string about, HistoryEvent entry, EntityId town, EntityId realm, double weight)
        {
            if (!world.Civilizations.Contains(realm) || !world.Settlements.Contains(town)) return;
            Seeded(name, entry, realm, weight, () =>
            {
                if (facts.Ruler(realm, entry.Year) is not ({ } ruler, _) || !facts.Stands(town, entry.Year)) return null;
                EntityId seat = facts.Capital(realm, entry.Year);
                if (seat.IsNone || seat == town) return null;
                int day = After(entry, 5, 30);
                var draft = new Draft(name, entry.Year, day, town, ruler.Id, town, entry.Id) { Realm = realm, SentTo = seat };
                draft.Names["town"] = town;
                Left(draft, town);
                switch (about)
                {
                    case "Famine":
                        Tell(draft, Count(entry, "lost"), 0.95, 1.9, entry.Id);
                        int times = facts.Blows(town).Count(blow => blow.Kind == EventKind.SettlementFamine && blow.Year < entry.Year && blow.Year >= entry.Year - 30);
                        if (times >= 2)
                        {
                            draft.Numbers["times"] = times;
                            draft.Bends.Add("FamineOften");
                        }

                        break;
                    case "Sacked":
                        Tell(draft, Count(entry, "lost"), 0.95, 1.8, entry.Id);
                        draft.Names["enemy"] = entry.Object;
                        break;
                    case "Mine":
                        draft.Words["metal"] = entry.DataValue("metal") ?? "iron";
                        draft.Numbers["years"] = Count(entry, "years");
                        draft.Bends.Remove("TownLeft");
                        draft.Bends.Add("MineYears");
                        break;
                    case "Road":
                        draft.Names["partner"] = entry.Location;
                        draft.Tag(entry.DataValue("cause")?.Contains("war", StringComparison.Ordinal) == true, "War");
                        draft.Bends.Add(entry.Kind == EventKind.TradeRouteClosed ? "RoadShut" : "RoadThin");
                        break;
                    default:
                        Tell(draft, Count(entry, "lost"), 0.95, 1.6, entry.Id);
                        draft.Words["part"] = entry.DataValue("part") ?? "a whole quarter";
                        draft.Bends.Add("FireCause");
                        break;
                }

                int last = world.Config.Calendar.DaysPerYear - 1, answered = day + Dice("answer", entry.Id).NextInt(12, 60);
                if (answered > last || !Dice("answered", entry.Id).Chance(0.6)) return new[] { draft };
                var answer = new Draft("Letter.Answer", entry.Year, answered, ruler.Id, town, seat, entry.Id) { Realm = realm, SentTo = town };
                answer.Tag(true, about);
                answer.Names["town"] = town;
                answer.Bends.Add("AnswerSilent");
                if (draft.Words.TryGetValue("metal", out string? metal)) answer.Words["metal"] = metal!;
                if (draft.Names.TryGetValue("partner", out EntityId partner)) answer.Names["partner"] = partner;
                return new[] { draft, answer };
            });
        }

        // ------------------------------------------------------------------- between people

        static double Rank(Figure figure) => figure.Offices.Count + (figure.Epithet is null ? 0 : 2);

        bool Grieves(HistoryEvent entry) => world.Figures[entry.Subject] is var dead
            && (dead.DeathCause is not DeathCause.OldAge || !dead.SpouseId.IsNone) && dead.Parents().Concat(dead.SpouseIds).Any();

        Draft[]? Grief(HistoryEvent entry)
        {
            Figure dead = world.Figures[entry.Subject];
            int age = dead.AgeIn(entry.Year);
            Figure? author = facts.Spouse(dead, entry.Year);
            bool wed = author is not null;
            author ??= dead.Parents().Where(world.Figures.Contains).Select(id => world.Figures[id]).FirstOrDefault(one => PaperFacts.Lives(one, entry.Year));
            if (author is null) return null;
            EntityId home = facts.Home(author, entry.Year);
            if (home.IsNone) return null;
            Figure? to = facts.Close(author, entry.Year).FirstOrDefault(one => facts.Home(one, entry.Year) != home);
            if (to is null) return null;
            int day = After(entry, 4, 20);
            var draft = new Draft("Letter.Grief", entry.Year, day, author.Id, to.Id, home, entry.Id) { Realm = author.CivilizationId };
            draft.Names["gone"] = dead.Id;
            draft.Numbers["years"] = Math.Max(1, age);
            bool violent = dead.DeathCause is DeathCause.Battle or DeathCause.Assassination or DeathCause.Execution or DeathCause.Duel or DeathCause.Poisoning;
            draft.Tag(age < 6, "Cradle");
            draft.Tag(age is >= 16 && !wed, "Grown");
            draft.Tag(wed, "Spouse");
            draft.Tag(violent, "Violent");
            draft.Tag(dead.DeathCause is DeathCause.Illness or DeathCause.Plague, "Sick");
            draft.Tag(dead.DeathCause == DeathCause.LostAtSea, "Sea");
            if (violent && entry.DataValue("cause") is { } cause)
            {
                draft.Words["death"] = cause;
                draft.Bends.Add("GriefHow");
            }

            int buried = facts.Children(author).Count(child => child.DeathYear <= entry.Year);
            if (!wed && buried >= 2)
            {
                draft.Numbers["buried"] = buried;
                draft.Bends.Add("GriefCount");
            }

            if (day + 60 >= world.Config.Calendar.DaysPerYear || !Dice("answered", entry.Id).Chance(0.7)) return new[] { draft };
            var comfort = new Draft("Letter.Comfort", entry.Year, day + 25, to.Id, author.Id, facts.Home(to, entry.Year), entry.Id) { Realm = to.CivilizationId };
            comfort.Names["gone"] = dead.Id;
            comfort.Tag(age < 6, "Cradle");
            comfort.Tag(wed, "Spouse");
            return new[] { draft, comfort };
        }

        Draft[]? Protest(HistoryEvent entry)
        {
            Figure author = world.Figures[entry.Subject];
            if (!PaperFacts.Lives(author, entry.Year) || facts.Ruler(entry.Object, entry.Year) is not ({ } ruler, _) || ruler.Id == author.Id) return null;
            EntityId home = facts.Home(author, entry.Year);
            if (home.IsNone) return null;
            string cause = entry.DataValue("cause") ?? string.Empty;
            var draft = new Draft("Letter.Protest", entry.Year, After(entry, 5, 40), author.Id, ruler.Id, home, entry.Id) { Realm = entry.Object };
            draft.Words["office"] = entry.DataValue("office") ?? string.Empty;
            draft.Words["cause"] = cause;
            draft.Tag(cause.Contains("war", StringComparison.Ordinal), "War");
            draft.Tag(cause.Contains("emptied", StringComparison.Ordinal), "Emptied");
            draft.Tag(cause.Contains("raising", StringComparison.Ordinal), "Raised");
            OfficeHolding? next = author.Offices.FirstOrDefault(one => one.FromYear > entry.Year);
            draft.Bends.Add(next is null ? "NeverAgain" : "OfficeAgain");
            if (next is not null)
            {
                draft.Numbers["later"] = next.FromYear - entry.Year;
                draft.Words["next"] = next.Title;
            }

            return new[] { draft };
        }

        Draft[]? Passed(HistoryEvent entry)
        {
            Figure author = world.Figures[entry.Subject];
            if (!PaperFacts.Lives(author, entry.Year) || entry.Object.Kind != EntityKind.Figure) return null;
            EntityId home = facts.Home(author, entry.Year);
            Figure? to = facts.Close(author, entry.Year).FirstOrDefault(one => one.Id != entry.Object);
            if (home.IsNone || to is null) return null;
            var draft = new Draft("Letter.Passed", entry.Year, After(entry, 5, 40), author.Id, to.Id, home, entry.Id) { Realm = author.CivilizationId };
            draft.Names["winner"] = entry.Object;
            draft.Words["office"] = entry.DataValue("office") ?? string.Empty;
            HistoryEvent? quarrel = All(EventKind.DisputeOpened).FirstOrDefault(one => one.Year >= entry.Year && one.Subject == author.Id && one.Object == entry.Object);
            if (quarrel is not null) draft.Bends.Add("PassedQuarrel");
            OfficeHolding? next = author.Offices.FirstOrDefault(one => one.FromYear > entry.Year);
            draft.Bends.Add(next is null ? "NeverChosen" : "ChosenLater");
            if (next is not null)
            {
                draft.Numbers["later"] = next.FromYear - entry.Year;
                draft.Words["next"] = next.Title;
            }

            return new[] { draft };
        }

        Draft? Tried(HistoryEvent entry)
        {
            if (!facts.Stands(entry.Location, entry.Year)) return null;
            HistoryEvent? arose = All(EventKind.HeresyArose).LastOrDefault(one => one.Id < entry.Id && one.Subject == entry.Extra?[0]);
            if (arose is null) return null;
            var draft = new Draft("Trial.Heresy", entry.Year, After(entry, 5, 40), entry.Location, EntityId.None, entry.Location, entry.Id) { Realm = entry.Subject };
            draft.Words["claim"] = arose.DataValue("claim") ?? string.Empty;
            draft.Names["faith"] = arose.Subject;
            draft.Numbers["dead"] = Count(entry, "dead");
            draft.Bends.Add(Count(entry, "dead") == 1 ? "TrialOne" : "TrialDead");
            return draft;
        }

        Draft[]? Heretic(HistoryEvent entry)
        {
            Figure author = world.Figures[entry.Object];
            EntityId home = facts.Home(author, entry.Year);
            Figure? to = facts.Close(author, entry.Year).FirstOrDefault();
            if (!PaperFacts.Lives(author, entry.Year) || home.IsNone || to is null) return null;
            var draft = new Draft("Letter.Heretic", entry.Year, After(entry, 5, 60), author.Id, to.Id, home, entry.Id) { Realm = author.CivilizationId };
            draft.Words["claim"] = entry.DataValue("claim") ?? string.Empty;
            draft.Names["faith"] = entry.Subject;
            HistoryEvent? forbidden = Next(EventKind.HeresyForbidden, entry, one => one.Object == entry.Subject);
            draft.Bends.Add(forbidden is null ? "HereticFree" : "HereticForbidden");
            if (forbidden is not null) draft.Numbers["later"] = forbidden.Year - entry.Year;
            HistoryEvent? tried = Next(EventKind.HeresyTried, entry, one => one.Extra?[0] == entry.Subject);
            return tried is not null && Tried(tried) is { } trial ? new[] { draft, trial } : new[] { draft };
        }

        Draft[]? MasonLetter(HistoryEvent entry)
        {
            Figure author = world.Figures[entry.Subject];
            if (!PaperFacts.Lives(author, entry.Year) || !facts.Stands(entry.Location, entry.Year)) return null;
            var draft = new Draft("Letter.Mason", entry.Year, After(entry, 5, 60), author.Id, entry.Location, entry.Location, entry.Id) { Realm = author.CivilizationId };
            draft.Tag(entry.DataValue("voice") == "walls", "Walls");
            draft.Names["town"] = entry.Location;
            draft.Names["work"] = entry.Object;
            draft.Bends.Add("MasonAlone");
            Left(draft, entry.Location);
            return new[] { draft };
        }

        Draft[]? Keeper(HistoryEvent entry)
        {
            Figure? author = world.Figures.FirstOrDefault(one => PaperFacts.Lives(one, entry.Year)
                && one.Letters.Exists(step => step.HouseId == entry.Subject && (step.ToYear is not int to || to >= entry.Year - 1)));
            author ??= world.Figures.FirstOrDefault(one => PaperFacts.Lives(one, entry.Year) && one.Occupation == Occupation.Scribe
                && one.Residences.Exists(home => home.SettlementId == entry.Location && home.FromYear < entry.Year));
            if (author is null) return null;
            EntityId place = facts.Home(author, entry.Year);
            Figure? to = facts.Close(author, entry.Year).FirstOrDefault();
            if (place.IsNone || to is null) return null;
            var draft = new Draft("Letter.Keeper", entry.Year, After(entry, 10, 60), author.Id, to.Id, place, entry.Id) { Realm = author.CivilizationId };
            draft.Names["town"] = entry.Location;
            draft.Names["house"] = entry.Subject;
            EntityId book = entry.Extra?.FirstOrDefault(id => id.Kind == EntityKind.Artifact) ?? EntityId.None;
            if (!book.IsNone)
            {
                draft.Names["book"] = book;
                draft.Tag(true, "Book");
            }

            draft.Tag(entry.DataValue("cause") == "abandoned with the town", "Left");
            draft.Numbers["lost"] = Math.Max(1, Count(entry, "lost"));
            draft.Bends.Add(Count(entry, "lost") > 1 ? "KeeperLost" : "None");
            return new[] { draft };
        }

        Draft[]? Sky(HistoryEvent entry)
        {
            Figure author = world.Figures[entry.Subject];
            EntityId home = facts.Home(author, entry.Year);
            if (!PaperFacts.Lives(author, entry.Year) || home.IsNone || Above(entry.Object, author, entry.Year) is not { IsNone: false } to) return null;
            string reading = entry.DataValue("reading") ?? string.Empty;
            var draft = new Draft("Letter.Sky", entry.Year, After(entry, 5, 40), author.Id, to, home, entry.Id) { Realm = entry.Object };
            draft.Words["reading"] = reading;
            draft.Tag(reading.Contains("returns every", StringComparison.Ordinal), "Measured");
            Claim? claim = author.Claims.Find(one => one.Year == entry.Year);
            draft.Numbers["later"] = (claim?.SettledYear ?? entry.Year) - entry.Year;
            draft.Bends.Add(claim?.Verdict switch { ClaimVerdict.Confirmed => "SkyRight", ClaimVerdict.Refuted => "SkyWrong", _ => "SkyOpen" });
            return new[] { draft };
        }

        Draft[]? Debt(HistoryEvent entry)
        {
            Figure author = world.Figures[entry.Subject], to = world.Figures[entry.Object];
            int year = entry.Year + 1;
            EntityId home = facts.Home(author, year);
            if (year > world.EndYear || !PaperFacts.Lives(author, year) || !PaperFacts.Lives(to, year) || home.IsNone || facts.Home(to, year).IsNone) return null;
            var draft = new Draft("Letter.Debt", year, Dice("day", entry.Id).NextInt(20, 340), author.Id, to.Id, home, entry.Id) { Realm = author.CivilizationId };
            draft.Bends.Add("DebtOpen");
            return new[] { draft };
        }

        Draft[]? Charge(HistoryEvent entry)
        {
            Figure author = world.Figures[entry.Subject];
            FigureDispute? dispute = author.Disputes.Find(one => one.Other(author.Id) == entry.Object && one.StartYear <= entry.Year && (one.EndYear is not int end || end >= entry.Year));
            if (dispute is null || !world.Settlements.Contains(entry.Location) || !facts.Stands(entry.Location, entry.Year)) return null;
            var draft = new Draft("Trial.Charge", entry.Year, After(entry, 5, 40), entry.Location, EntityId.None, entry.Location, entry.Id) { Realm = facts.RealmOf(entry.Location, entry.Year) };
            draft.Names["one"] = entry.Subject;
            draft.Names["other"] = entry.Object;
            draft.Tag(dispute.Cause == DisputeCause.PassedOverForOffice, "Post");
            draft.Tag(dispute.Cause == DisputeCause.OfficeRevoked, "Office");
            draft.Tag(dispute.Cause == DisputeCause.SuccessionPassedOver, "Lost");
            draft.Tag(dispute.Cause == DisputeCause.KinMurdered, "Kin");
            draft.Tag(dispute.Cause == DisputeCause.Accusation, "Word");
            draft.Numbers["years"] = Math.Max(1, (dispute.EndYear ?? entry.Year) - entry.Year);
            draft.Bends.Add(dispute.Outcome switch
            {
                DisputeOutcome.Reconciled or DisputeOutcome.Settled => "ChargePeace",
                DisputeOutcome.Killed or DisputeOutcome.Wounded => "ChargeBlood",
                _ => "ChargeOpen",
            });
            return new[] { draft };
        }

        // ------------------------------------------------------------------- nailed to a gate

        static bool Robbery(HistoryEvent entry) => entry.DataValue("cause") is { } cause
            && (cause.Contains("robbed", StringComparison.Ordinal) || cause.Contains("set upon", StringComparison.Ordinal) || cause.Contains("armed men", StringComparison.Ordinal));

        Draft[]? Robbers(HistoryEvent entry)
        {
            if (!facts.Stands(entry.Location, entry.Year)) return null;
            var draft = new Draft("Notice.Robbers", entry.Year, After(entry, 5, 40), entry.Location, EntityId.None, entry.Location, entry.Id) { Realm = facts.RealmOf(entry.Location, entry.Year) };
            draft.Names["who"] = entry.Subject;
            draft.Names["town"] = entry.Location;
            int times = All(EventKind.JourneyWaylaid).Count(one => one.Location == entry.Location && one.Year <= entry.Year && one.Year > entry.Year - 15);
            draft.Numbers["times"] = times;
            draft.Bends.Add(times >= 3 ? "RobbedOften" : "RobbersNever");
            return new[] { draft };
        }

        Draft[]? Missing(HistoryEvent entry)
        {
            Figure gone = world.Figures[entry.Subject];
            Figure? author = facts.Spouse(gone, entry.Year)
                ?? gone.Parents().Concat(gone.ChildIds).Where(world.Figures.Contains).Select(id => world.Figures[id]).FirstOrDefault(one => PaperFacts.Lives(one, entry.Year));
            EntityId from = entry.Extra?.FirstOrDefault(id => id.Kind == EntityKind.Settlement) ?? EntityId.None;
            if (author is null || from.IsNone || !facts.Stands(from, entry.Year) || from == entry.Location) return null;
            var draft = new Draft("Notice.Missing", entry.Year, After(entry, 40, 90), author.Id, EntityId.None, from, entry.Id) { Realm = author.CivilizationId };
            draft.Names["who"] = gone.Id;
            draft.Names["dest"] = entry.Location;
            draft.Numbers["years"] = gone.AgeIn(entry.Year);
            draft.Words["way"] = entry.DataValue("cause") ?? string.Empty;
            draft.Bends.Add("MissingDead");
            if (facts.DeathOf(gone.Id) is { } death) draft.Events.Add(death.Id);
            return new[] { draft };
        }

        Draft[]? LostThing(HistoryEvent entry)
        {
            if (!world.Settlements.Contains(entry.Location) || !facts.Stands(entry.Location, entry.Year)) return null;
            var draft = new Draft("Notice.Lost", entry.Year, After(entry, 10, 60), entry.Location, EntityId.None, entry.Location, entry.Id) { Realm = facts.RealmOf(entry.Location, entry.Year) };
            draft.Names["thing"] = entry.Subject;
            draft.Tag(world.Artifacts[entry.Subject].Kind == ArtifactKind.Tome, "Book");
            HistoryEvent? found = Next(EventKind.ArtifactFound, entry, one => one.Subject == entry.Subject) ?? Next(EventKind.ArtifactRecovered, entry, one => one.Subject == entry.Subject);
            draft.Bends.Add(found is null ? "ThingNever" : "ThingFound");
            if (found is not null) draft.Numbers["later"] = found.Year - entry.Year;
            return new[] { draft };
        }

        Draft[]? Forbidden(HistoryEvent entry)
        {
            if (facts.Ruler(entry.Subject, entry.Year) is not ({ } ruler, _) || facts.Capital(entry.Subject, entry.Year) is not { IsNone: false } seat) return null;
            string claim = entry.DataValue("claim") ?? string.Empty;
            var draft = new Draft("Notice.Forbidden", entry.Year, After(entry, 5, 40), ruler.Id, EntityId.None, seat, entry.Id) { Realm = entry.Subject };
            draft.Words["claim"] = claim;
            draft.Names["faith"] = entry.Object;
            draft.Names["town"] = entry.Location;
            HistoryEvent? arose = All(EventKind.HeresyArose).LastOrDefault(one => one.Id < entry.Id && one.Subject == entry.Object && one.DataValue("claim") == claim);
            if (arose is { Object.Kind: EntityKind.Figure } && PaperFacts.Lives(world.Figures[arose.Object], entry.Year) && arose.Object != ruler.Id)
            {
                draft.Names["leader"] = arose.Object;
                draft.Tag(true, "Leader");
            }

            HistoryEvent? tried = Next(EventKind.HeresyTried, entry, one => one.Extra?[0] == entry.Object);
            HistoryEvent? accepted = Next(EventKind.HeresyAccepted, entry, one => one.Subject == entry.Object);
            if (tried is not null)
            {
                draft.Bends.Add("ForbiddenTried");
                draft.Numbers["later"] = tried.Year - entry.Year;
            }
            else if (accepted is not null)
            {
                draft.Bends.Add("ForbiddenAccepted");
                draft.Numbers["later"] = accepted.Year - entry.Year;
            }

            return new[] { draft };
        }

        Draft[]? Coin(HistoryEvent entry)
        {
            if (facts.Ruler(entry.Subject, entry.Year) is not ({ } ruler, _) || !world.Settlements.Contains(entry.Location) || !facts.Stands(entry.Location, entry.Year)) return null;
            var draft = new Draft("Notice.Coin", entry.Year, After(entry, 5, 40), ruler.Id, EntityId.None, entry.Location, entry.Id) { Realm = entry.Subject };
            draft.Words["worth"] = entry.DataValue("worth") ?? string.Empty;
            draft.Bends.Add("CoinWorth");
            return new[] { draft };
        }

        Draft[]? Water(HistoryEvent entry)
        {
            if (!facts.Stands(entry.Subject, entry.Year)) return null;
            var draft = new Draft("Notice.Water", entry.Year, After(entry, 5, 40), entry.Subject, EntityId.None, entry.Subject, entry.Id) { Realm = entry.Location };
            draft.Words["water"] = entry.DataValue("water") ?? string.Empty;
            draft.Numbers["dead"] = Count(entry, "lost");
            draft.Bends.Add("NoticeDead");
            return new[] { draft };
        }

        // ------------------------------------------------------------------- one life

        void FromLife(Figure figure)
        {
            EntityId realm = figure.CivilizationId;
            foreach (FigureAffinity one in figure.Affinities)
            {
                if (one.OpenerId != figure.Id || one.Acts.Find(act => act.Stage == AffinityStage.Lover) is not { } act) continue;
                seeds.Add(new Seed("Letter.Love", act.Year, realm, 1, () => Love(one, act.Year)));
            }

            foreach (FigurePlot plot in figure.Plots)
            {
                if (plot.LeaderId == figure.Id && plot.WasKnown && plot.EndYear is not null) seeds.Add(new Seed("Letter.Plot", plot.StartYear, plot.RealmId, 1, () => Plot(plot)));
            }

            foreach (OfficeHolding office in figure.Offices)
            {
                if (office.Kind == OfficeKind.Governor && !office.ScopeId.IsNone && figure.Residences.Exists(home => home.Reason == ResidenceReason.Posting && home.FromYear == office.FromYear))
                    seeds.Add(new Seed("Letter.Posting", office.FromYear, office.CivilizationId, 1, () => Posting(figure, office)));
            }

            foreach (Journey journey in figure.Journeys)
            {
                if (journey.Outcome == JourneyOutcome.Lost || journey.ReturnYear is not int back || back > world.EndYear || !PaperFacts.Lives(figure, back)) continue;
                if (journey.Itinerary is { SettlementIds.Count: >= 4 } && journey.Kind is JourneyKind.Visit or JourneyKind.Trade or JourneyKind.Pilgrimage or JourneyKind.Mission or JourneyKind.Wandering)
                    seeds.Add(new Seed("Travel.Road", back, realm, Rank(figure) + (journey.Kind == JourneyKind.Visit ? 0 : 4), () => Road(figure, journey, back)));
                if (journey.Kind == JourneyKind.Trade) seeds.Add(new Seed("Account.Trade", back, realm, journey.Outcome == JourneyOutcome.Waylaid ? 2 : 1, () => Reckoning(figure, journey, back)));
            }

            if (figure.DeathYear is int died && figure.AgeIn(died) >= 40 && figure.DeathCause is DeathCause.OldAge or DeathCause.Illness)
                seeds.Add(new Seed("Will.Life", died - 1, realm, Rank(figure) + (figure.ChildIds.Count > 0 ? 2 : 0), () => Will(figure, died)));
        }

        Draft[]? Love(FigureAffinity affinity, int year)
        {
            Figure author = world.Figures[affinity.OpenerId], to = world.Figures[affinity.FriendId];
            EntityId home = facts.Home(author, year);
            if (!PaperFacts.Lives(author, year) || !PaperFacts.Lives(to, year) || home.IsNone || facts.WedBy(author.Id, to.Id, year - 1)) return null;
            HistoryEvent? known = world.Chronicle.Events.FirstOrDefault(entry => entry.Year == year && entry.Kind == EventKind.AffinityDeepened
                && ((entry.Subject == author.Id && entry.Object == to.Id) || (entry.Subject == to.Id && entry.Object == author.Id)));
            if (known is null) return null;
            var draft = new Draft("Letter.Love", year, Dice("day", known.Id).NextInt(20, 340), author.Id, to.Id, home, known.Id) { Realm = author.CivilizationId };
            draft.Numbers["years"] = Math.Max(2, year - affinity.StartYear);
            if (facts.Spouse(author, year) is { } wed)
            {
                draft.Names["wed"] = wed.Id;
                draft.Bends.Add("LoveMarried");
            }
            else if (facts.WeddingOf(author.Id, to.Id) is int wedding)
            {
                draft.Numbers["later"] = wedding - year;
                draft.Bends.Add(wedding == year ? "LoveSoon" : "LoveWed");
            }
            else draft.Bends.Add("LoveNever");
            return new[] { draft };
        }

        Draft[]? Plot(FigurePlot plot)
        {
            Figure leader = world.Figures[plot.LeaderId];
            PlotMember? joined = plot.Members.FirstOrDefault(one => one.Witting && one.FigureId != plot.BetrayerId) ?? plot.Members.FirstOrDefault(one => one.Witting);
            int end = plot.EndYear!.Value;
            HistoryEvent? known = null;
            foreach (EventKind kind in new[] { EventKind.ConspiracyExposed, EventKind.ConspiracyAttempted, EventKind.RulerDeposed })
                known ??= All(kind).FirstOrDefault(one => one.Year >= plot.StartYear && one.Year <= end && one.References().Contains(leader.Id) && one.References().Contains(plot.TargetId));
            if (joined is null || known is null) return null;
            Figure member = world.Figures[joined.FigureId];
            int year = Math.Max(plot.StartYear, joined.JoinedYear);
            EntityId home = facts.Home(leader, year);
            if (year > known.Year || !PaperFacts.Lives(leader, year) || !PaperFacts.Lives(member, year) || home.IsNone) return null;
            var letter = new Draft("Letter.Plot", year, Dice("day", known.Id).NextInt(10, 120), leader.Id, member.Id, home, known.Id) { Realm = plot.RealmId };
            string aim = plot.Objective == PlotObjective.Assassinate ? "Kill" : "Depose";
            letter.Names["target"] = plot.TargetId;
            letter.Tag(true, aim);
            letter.Tag(plot.Cause == PlotCause.SuccessionPassedOver, "Lost");
            letter.Tag(plot.Cause == PlotCause.OfficeRevoked, "Office");
            letter.Tag(plot.Cause == PlotCause.KinMurdered, "Kin");
            letter.Tag(plot.Cause == PlotCause.QuarrelBeyondReach, "Quarrel");
            letter.Numbers["later"] = known.Year - year;
            letter.Bends.Add(plot.Outcome switch
            {
                PlotOutcome.Exposed => "PlotFound",
                PlotOutcome.Betrayed => "PlotGiven",
                PlotOutcome.Succeeded => "PlotDone",
                _ => "PlotFailed",
            });
            letter.SentTo = facts.Home(member, year);
            if (plot.Outcome is not (PlotOutcome.Exposed or PlotOutcome.Betrayed) || known.Kind != EventKind.ConspiracyExposed || !world.Settlements.Contains(known.Location)) return new[] { letter };

            // The letter ended in the court's own chest.
            letter.SentTo = known.Location;
            var trial = new Draft("Trial.Plot", known.Year, After(known, 5, 60), known.Location, EntityId.None, known.Location, known.Id) { Realm = plot.RealmId };
            trial.Names["leader"] = leader.Id;
            trial.Names["member"] = member.Id;
            trial.Names["target"] = plot.TargetId;
            trial.Tag(true, aim);
            trial.Tag(plot.Outcome == PlotOutcome.Betrayed, "Given");
            bool hanged = leader.DeathCause == DeathCause.Execution && leader.DeathYear >= known.Year;
            trial.Bends.Add(hanged ? "TrialHanged" : "TrialSpared");
            if (leader.DeathYear is int died) trial.Numbers["later"] = died - known.Year;
            if (hanged && facts.DeathOf(leader.Id) is { } death) trial.Events.Add(death.Id);
            return new[] { letter, trial };
        }

        string TownTag(EntityId town, int year)
        {
            Settlement place = world.Settlements[town];
            return place.Specialization == SettlementSpecialization.None || place.SpecializedYear > year ? "None" : place.Specialization.ToString();
        }

        Draft[]? Posting(Figure author, OfficeHolding office)
        {
            int year = office.FromYear;
            if (!PaperFacts.Lives(author, year) || !facts.Stands(office.ScopeId, year)) return null;
            Figure? to = facts.Close(author, year).FirstOrDefault(one => facts.Home(one, year) != office.ScopeId);
            HistoryEvent? granted = world.Chronicle.Events.FirstOrDefault(entry => entry.Year == year && entry.Kind == EventKind.OfficeGranted && entry.Subject == author.Id && entry.Location == office.ScopeId);
            if (to is null || granted is null) return null;
            var draft = new Draft("Letter.Posting", year, Dice("day", granted.Id).NextInt(60, 340), author.Id, to.Id, office.ScopeId, granted.Id) { Realm = office.CivilizationId };
            draft.Names["town"] = office.ScopeId;
            bool small = year - world.Settlements[office.ScopeId].FoundedYear < 12;
            draft.Tag(small, "Small");
            if (!small) draft.Tag(true, TownTag(office.ScopeId, year));
            HistoryEvent? revoked = office.ToYear is int until ? All(EventKind.OfficeRevoked).FirstOrDefault(one => one.Subject == author.Id && one.Year == until) : null;
            draft.Numbers["years"] = (office.ToYear ?? world.EndYear) - year;
            draft.Bends.Add(revoked is not null ? "PostRevoked" : draft.Numbers["years"] >= 2 ? "PostStayed" : "None");
            return new[] { draft };
        }

        Draft[]? Road(Figure author, Journey journey, int year)
        {
            EntityId home = journey.ReturnSettlementId;
            IReadOnlyList<EntityId> stops = journey.Itinerary!.SettlementIds;
            if (home.IsNone || !facts.Stands(home, year) || facts.OfJourney(author, journey) is not { } entry) return null;
            var draft = new Draft("Travel.Road", year, Math.Max(journey.ReturnDay ?? 0, 5), author.Id, EntityId.None, home, entry.Id) { Realm = author.CivilizationId };
            draft.Names["dest"] = journey.ToSettlementId;
            draft.Numbers["days"] = journey.Itinerary.OneWayDays;
            draft.Tag(true, journey.Kind switch
            {
                JourneyKind.Trade => "TradeTrip", JourneyKind.Pilgrimage => "Pilgrim", JourneyKind.Mission => "Mission", JourneyKind.Visit => "VisitTrip", _ => "Wander",
            });
            draft.Tag(journey.Outcome == JourneyOutcome.Waylaid, "Robbed");
            int second = Math.Max(2, stops.Count / 2);
            for (int i = 1; i <= 2; i++)
            {
                EntityId town = stops[i == 1 ? 1 : second];
                string n = i.ToString(CultureInfo.InvariantCulture);
                draft.Names["town" + n] = town;
                HistoryEvent? blow = facts.Blows(town).LastOrDefault(one => one.Year <= journey.Year && one.Year >= journey.Year - 1
                    && one.Kind is EventKind.SettlementFamine or EventKind.TownBurned or EventKind.PlagueBegan or EventKind.PlagueSpread && Count(one, "lost") >= 15);
                string seen = blow?.Kind switch { EventKind.SettlementFamine => "Hunger", EventKind.TownBurned => "Burnt", null => string.Empty, _ => "Sick" };
                if (blow is not null && Dice("saw", blow.Id).Chance(0.6))
                {
                    draft.Tag(true, n + seen);
                    draft.Events.Add(blow.Id);
                    continue;
                }

                draft.Tag(true, n + TownTag(town, year));
                if (blow is null) continue;
                draft.Names["missed"] = town;
                draft.Bends.Add("Missed" + seen);
                draft.Events.Add(blow.Id);
            }

            return new[] { draft };
        }

        Draft[]? Will(Figure author, int died)
        {
            int year = died - 1;
            EntityId home = facts.Home(author, year);
            if (home.IsNone || facts.DeathOf(author.Id) is not { } death) return null;
            List<Figure> living = facts.Children(author).Where(child => child.BirthYear <= year && (child.DeathYear is not int gone || gone > year)).OrderBy(child => child.BirthYear).ThenBy(child => child.Id).ToList();
            Figure? spouse = facts.Spouse(author, year);
            EntityId to = living.Count > 0 ? living[0].Id : spouse?.Id ?? EntityId.None;
            var draft = new Draft("Will.Life", year, Dice("day", death.Id).NextInt(20, 340), author.Id, to, home, death.Id) { Realm = author.CivilizationId, SentTo = home };
            if (living.Count > 0)
            {
                draft.Names["heir"] = living[0].Id;
                draft.Tag(true, "Heir");
            }

            if (living.Count > 1)
            {
                draft.Names["second"] = living[1].Id;
                draft.Tag(true, "Second");
            }

            if (spouse is not null)
            {
                draft.Names["spouse"] = spouse.Id;
                draft.Tag(true, "Married");
            }

            Artifact? thing = world.Artifacts.FirstOrDefault(one => one.LostYear is not int gone || gone > year ? one.Provenance.LastOrDefault(kept => kept.Year <= year)?.OwnerId == author.Id : false);
            if (thing is not null)
            {
                draft.Names["thing"] = thing.Id;
                draft.Tag(true, "Thing");
            }

            if (facts.Close(author, year).FirstOrDefault(one => one.Id != to && one.Id != spouse?.Id && !author.ChildIds.Contains(one.Id)) is { } friend)
            {
                draft.Names["friend"] = friend.Id;
                draft.Tag(true, "Friend");
            }

            int named = Math.Min(2, living.Count);
            draft.Numbers["named"] = named;
            draft.Numbers["living"] = living.Count;
            draft.Bends.Add(living.Count > 2 ? "WillChildren" : "WillSoon");
            return new[] { draft };
        }

        Draft[]? Reckoning(Figure author, Journey journey, int year)
        {
            EntityId home = journey.ReturnSettlementId;
            if (home.IsNone || !facts.Stands(home, year) || home == journey.ToSettlementId || facts.OfJourney(author, journey) is not { } entry) return null;
            var draft = new Draft("Account.Trade", year, Math.Max(journey.ReturnDay ?? 0, 5), author.Id, EntityId.None, home, entry.Id) { Realm = author.CivilizationId };
            EntityId dest = journey.ToSettlementId;
            draft.Names["dest"] = dest;
            IRng rng = Dice("goods", entry.Id);
            int total = 0;
            bool robbed = journey.Outcome == JourneyOutcome.Waylaid;
            foreach (bool sold in new[] { true, false })
            {
                string sort = TownTag(sold ? home : dest, year);
                string[] wares = Wares.First(one => one.Of.ToString() == sort).Goods;
                int first = rng.Fork("ware", sold ? 1 : 0).NextInt(wares.Length);
                for (int i = 0; i < 2; i++)
                {
                    IRng line = rng.Fork(sold ? "sold" : "bought", i);
                    int count = line.NextInt(3, 40), price = count * line.NextInt(2, 9);
                    if (!sold && robbed) price = price * 2;
                    string good = wares[(first + i) % wares.Length];
                    if (draft.Goods.Exists(one => one.Good == good)) continue;
                    draft.Goods.Add((good, count, sold ? price : -price));
                    total += sold ? price : -price;
                }
            }

            int toll = rng.Fork("toll").NextInt(8, 40);
            draft.Goods.Add(("Toll", 0, -toll));
            total -= toll;
            draft.Numbers["gain"] = Math.Abs(total);
            draft.Tag(total > 0, "Up");
            draft.Tag(total <= 0, "Down");
            draft.Tag(robbed, "Robbed");
            HistoryEvent? blow = facts.Blows(dest).LastOrDefault(one => one.Year <= year && one.Year >= journey.Year && one.Kind is EventKind.PlagueBegan or EventKind.PlagueSpread && Count(one, "lost") >= 15);
            if (blow is not null)
            {
                draft.Tag(true, "Sick");
                draft.Events.Add(blow.Id);
            }

            HistoryEvent? hunger = facts.Blows(dest).LastOrDefault(one => one.Year <= year && one.Year >= journey.Year && one.Kind == EventKind.SettlementFamine);
            if (hunger is not null)
            {
                draft.Tag(true, "Dear");
                draft.Events.Add(hunger.Id);
            }

            War? war = world.Wars.FirstOrDefault(one => one.Involves(draft.Realm) && one.StartYear < year && (one.EndYear is not int end || end >= year));
            if (war is not null)
            {
                draft.Names["war"] = war.Id;
                draft.Tag(true, "War");
            }

            draft.Bends.Add("AccountPlain");
            return new[] { draft };
        }
    }
}
