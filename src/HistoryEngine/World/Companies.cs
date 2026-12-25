using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Events;
using HistoryEngine.Peoples;

namespace HistoryEngine.World;

/// <summary>
/// Soldiers a peace left with nothing to do, and what they do about it.
/// </summary>
/// <remarks>
/// <para>A company is raised where a long war ends, camps there, and looks for the next one. Whoever is
/// weaker in a war hires it. Paid, it is men on that side of every battle. Unpaid, it lives off the roads:
/// it raises <see cref="Settlement.Banditry"/>, which the trade routes and the unrest already read.</para>
///
/// <para><b>Its men are counted apart from the towns'.</b> The levy never leaves the population either; an
/// army here is a number taken for the day. So a company takes nobody from a town and gives nobody
/// back.</para>
///
/// <para>A realm with a written history does not hire: what fought its wars is its author's to say.</para>
/// </remarks>
public static class Companies
{
    /// <summary>How long a war has to last before it makes men who know nothing else.</summary>
    private const int HardeningYears = 4;

    private const double RaisingChance = 0.55;

    /// <summary>One company for this many realms, at most.</summary>
    private const int RealmsPerCompany = 3;

    private const double LevyShare = 0.30;
    private const int FewestMen = 60;
    private const int MostMen = 1200;

    /// <summary>How far off a realm looks for men to hire.</summary>
    private const double HiringRange = 4000.0;

    private const double HiringChance = 0.40;

    /// <summary>The chance in any year that a paymaster in good order has no money.</summary>
    private const double UnpaidChance = 0.02;

    /// <summary>How much a year of robbing adds to the banditry of the towns it reaches.</summary>
    private const double Robbery = 0.30;
    private const double RobberyRange = 420.0;

    private const double LossPerYear = 0.08;

    /// <summary>The first word of a name, with the noun it stands before.</summary>
    private static readonly string[] Styles =
    {
        "Grey Company", "Black Company", "Red Company", "White Company", "Long Company", "Iron Company",
        "Broken Company", "Last Company", "Free Company", "Old Company", "Lost Banner", "Winter Company",
    };

    /// <summary>What a side of a war has in its pay, in men.</summary>
    public static int MenFor(WorldState world, War war, IReadOnlyList<EntityId> side)
    {
        if (world.Features.Vassals is not { } state) return 0;

        int men = 0;
        foreach (FreeCompany company in state.Companies)
        {
            if (company.Current is { } work && work.WarId == war.Id && side.Contains(work.EmployerId)) men += company.Men;
        }

        return men;
    }

    /// <summary>How many companies a realm is paying.</summary>
    public static int PaidBy(WorldState world, EntityId realm)
    {
        if (world.Features.Vassals is not { } state) return 0;

        int paid = 0;
        foreach (FreeCompany company in state.Companies)
        {
            if (company.Current?.EmployerId == realm) paid++;
        }

        return paid;
    }

    internal static void Tick(WorldState world, VassalState state, int year, IRng rng)
    {
        foreach (FreeCompany company in state.Companies)
        {
            if (!company.IsActive) continue;

            IRng own = rng.Fork("company", company.Number);
            KeepBase(world, company);
            KeepCaptain(world, company, year, own);
            switch (company.Standing)
            {
                case CompanyStanding.Hired: Serve(world, company, year, own); break;
                case CompanyStanding.Robbing: Rob(world, company, year, own); break;
                default: Wait(world, company, year, own); break;
            }
        }

        // The wars that ended since the last time this ran.
        foreach (War war in world.Wars)
        {
            if (war.EndYear == year - 1) Raise(world, state, war, year, rng.Fork("raise", war.Id.ToDiscriminator()));
        }

        foreach (War war in new List<War>(world.ActiveWars()))
        {
            Hire(world, state, war, year, rng.Fork("hire", war.Id.ToDiscriminator()));
        }
    }

    private static void Raise(WorldState world, VassalState state, War war, int year, IRng rng)
    {
        if (war.EndYear - war.StartYear < HardeningYears || war.BattleIds.Count < 2) return;

        int active = 0, realms = 0;
        foreach (FreeCompany company in state.Companies) if (company.IsActive) active++;
        foreach (Civilization _ in world.ActiveCivilizations()) realms++;
        if (active * RealmsPerCompany >= realms || !rng.Chance(RaisingChance)) return;

        var homes = new List<Civilization>();
        foreach (EntityId id in war.Attackers) Consider(id);
        foreach (EntityId id in war.Defenders) Consider(id);
        if (homes.Count == 0) return;

        Civilization home = rng.Pick(homes);
        Settlement town = rng.Pick(TownsOf(world, home));
        int men = Math.Clamp((int)(Diplomacy.Levy(world, home) * LevyShare), FewestMen, MostMen);
        var raised = new FreeCompany(state.Companies.Count, NameAt(state, town, rng), home.Id, town.Id, year, men);
        state.Companies.Add(raised);
        KeepCaptain(world, raised, year, rng);

        world.Chronicle.Record(
            year, EventKind.CompanyRaised, town.Id, obj: raised.CaptainId, location: home.Id,
            extra: new[] { war.Id },
            data: Chronicle.Data(("company", Called(raised)), ("men", men.ToString(System.Globalization.CultureInfo.InvariantCulture))));

        void Consider(EntityId id)
        {
            Civilization realm = world.Civilizations[id];
            if (realm.IsActive && !IsHistoric(world, id) && TownsOf(world, realm).Count > 0) homes.Add(realm);
        }
    }

    private static void Hire(WorldState world, VassalState state, War war, int year, IRng rng)
    {
        foreach (EntityId id in war.Attackers) if (IsHistoric(world, id)) return;
        foreach (EntityId id in war.Defenders) if (IsHistoric(world, id)) return;

        int attack = Diplomacy.Levy(world, war.Attackers) + MenFor(world, war, war.Attackers);
        int defence = Diplomacy.Levy(world, war.Defenders) + MenFor(world, war, war.Defenders);

        // The weaker side is the one that needs more men, and it has the first word.
        bool attackersFirst = attack < defence;
        if (!Seek(attackersFirst ? war.AggressorId : war.DefenderId)) Seek(attackersFirst ? war.DefenderId : war.AggressorId);

        bool Seek(EntityId employerId)
        {
            Civilization employer = world.Civilizations[employerId];
            if (!employer.IsActive || !world.Settlements.Contains(employer.CapitalId) || PaidBy(world, employerId) > 0) return false;

            Settlement seat = world.Settlements[employer.CapitalId];
            FreeCompany? found = null;
            double nearest = HiringRange;
            foreach (FreeCompany company in state.Companies)
            {
                if (company.Standing is not (CompanyStanding.Idle or CompanyStanding.Robbing)) continue;
                if (company.Contracts.Exists(work => work.WarId == war.Id && work.LeftUnpaid)) continue;

                Settlement camp = world.Settlements[company.BaseId];
                double distance = world.Distance(seat.X, seat.Z, camp.X, camp.Z);
                if (distance >= nearest) continue;
                nearest = distance;
                found = company;
            }

            if (found is null) return false;
            double chance = found.Standing == CompanyStanding.Robbing ? HiringChance * 0.5 : HiringChance;
            if (!rng.Chance(chance)) return false;

            found.Contracts.Add(new CompanyContract(employerId, war.Id, year));
            Turn(found, CompanyStanding.Hired, year);
            found.BaseId = seat.Id;
            world.Chronicle.Record(
                year, EventKind.CompanyHired, employerId, obj: war.Id, location: seat.Id,
                extra: Leader(found), data: Chronicle.Data(("company", Called(found))),
                // The first pay makes a company known. The rest is its living.
                significance: found.Contracts.Count == 1 ? Significance.Notable : Significance.Routine);
            return true;
        }
    }

    /// <summary>A year of a contract: the war goes on, or the money does not.</summary>
    private static void Serve(WorldState world, FreeCompany company, int year, IRng rng)
    {
        CompanyContract work = company.Current!;
        Civilization employer = world.Civilizations[work.EmployerId];
        War war = world.Wars[work.WarId];

        if (Fought(world, war, year - 1)) company.Men = Math.Max(1, (int)(company.Men * (1.0 - LossPerYear)));

        double broke = UnpaidChance + (0.07 * employer.Fortunes.Weariness) + (0.05 * employer.Fortunes.Calamity)
            + (0.10 * Markets.Emptiness(world, employer.Id));
        bool over = !war.IsActive || !employer.IsActive;
        if (over) broke += 0.10;

        if (!employer.IsActive || rng.Chance(broke))
        {
            work.To = year;
            work.LeftUnpaid = true;
            TurnRobber(world, company, employer, year, rng);
        }
        else if (over)
        {
            work.To = year;
            Turn(company, CompanyStanding.Idle, year);
        }
    }

    private static void Wait(WorldState world, FreeCompany company, int year, IRng rng)
    {
        int idle = year - company.StandingSince;
        if (idle < 2) return;

        if (rng.Fork("home").Chance(0.02 + (0.01 * idle)))
        {
            Disband(world, company, year, "for want of a war to fight in");
        }
        else if (rng.Fork("rob").Chance(0.05))
        {
            TurnRobber(world, company, null, year, rng);
        }
    }

    private static void TurnRobber(WorldState world, FreeCompany company, Civilization? unpaidBy, int year, IRng rng)
    {
        // It takes its pay where it was owed it.
        if (unpaidBy is { IsActive: true } && TownsOf(world, unpaidBy) is { Count: > 0 } towns)
        {
            company.BaseId = rng.Fork("haunt").Pick(towns).Id;
        }

        Turn(company, CompanyStanding.Robbing, year);
        Plunder(world, company);
        world.Chronicle.Record(
            year, EventKind.CompanyTurnedRobber, company.BaseId, obj: unpaidBy?.Id ?? EntityId.None,
            extra: Leader(company), data: Chronicle.Data(("company", Called(company))),
            significance: company.HasRobbed ? Significance.Routine : Significance.Notable);
        company.HasRobbed = true;
    }

    private static void Rob(WorldState world, FreeCompany company, int year, IRng rng)
    {
        Settlement haunt = world.Settlements[company.BaseId];
        if (world.Civilizations.Contains(haunt.CivilizationId))
        {
            Civilization realm = world.Civilizations[haunt.CivilizationId];
            double hunters = Diplomacy.Levy(world, realm) * (Vassalage.IsFighting(world, realm.Id) ? 0.3 : 1.0);
            double caught = 0.45 * hunters / (hunters + (2.0 * company.Men));
            if (rng.Fork("hunt").Chance(caught))
            {
                haunt.Banditry *= 0.5;
                Disband(world, company, year, "hunted down by the levies of " + realm.Name);
                return;
            }
        }

        if (rng.Fork("scatter").Chance(0.08))
        {
            Disband(world, company, year, "there being nothing left to share");
            return;
        }

        Plunder(world, company);
    }

    private static void Plunder(WorldState world, FreeCompany company)
    {
        Settlement haunt = world.Settlements[company.BaseId];
        foreach (Settlement town in world.Settlements)
        {
            if (!town.IsActive) continue;
            double distance = world.Distance(haunt.X, haunt.Z, town.X, town.Z);
            if (distance > RobberyRange) continue;

            town.Banditry = DetMath.Clamp01(town.Banditry + (Robbery * (1.0 - (0.6 * distance / RobberyRange))));
        }
    }

    private static void Disband(WorldState world, FreeCompany company, int year, string cause)
    {
        company.EndedYear = year;
        company.Ending = cause;
        Turn(company, CompanyStanding.Gone, year);
        world.Chronicle.Record(
            year, EventKind.CompanyDisbanded, company.BaseId, extra: Leader(company),
            data: Chronicle.Data(
                ("company", Called(company)),
                ("years", Chronicle.Years(Math.Max(1, year - company.RaisedYear))),
                ("cause", cause)));
    }

    private static void Turn(FreeCompany company, CompanyStanding standing, int year)
    {
        company.Standing = standing;
        company.StandingSince = year;
    }

    /// <summary>Moves a camp whose town is gone to the nearest one that stands.</summary>
    private static void KeepBase(WorldState world, FreeCompany company)
    {
        Settlement camp = world.Settlements[company.BaseId];
        if (camp.IsActive) return;

        double nearest = double.PositiveInfinity;
        foreach (Settlement town in world.Settlements)
        {
            if (!town.IsActive) continue;
            double distance = world.DistanceSquared(camp.X, camp.Z, town.X, town.Z);
            if (distance >= nearest) continue;
            nearest = distance;
            company.BaseId = town.Id;
        }
    }

    /// <summary>
    /// Finds a captain when there is none: the best known soldier of the country with no post to leave,
    /// or somebody nobody had heard of.
    /// </summary>
    private static void KeepCaptain(WorldState world, FreeCompany company, int year, IRng rng)
    {
        if (!company.CaptainId.IsNone)
        {
            Figure captain = world.Figures[company.CaptainId];
            if (captain.IsAlive && !HasPost(captain)) return;
        }

        Settlement camp = world.Settlements[company.BaseId];
        if (!world.Civilizations.Contains(camp.CivilizationId)) return;
        Civilization realm = world.Civilizations[camp.CivilizationId];
        if (!realm.IsActive) return;

        Figure? best = null;
        foreach (Figure soldier in Ranks.Muster(world, realm, year))
        {
            if (HasPost(soldier) || Leads(world, soldier.Id) || soldier.Rank < MilitaryRank.FileLeader) continue;
            if (best is null || Campaigns.Renown(soldier) > Campaigns.Renown(best)) best = soldier;
        }

        best ??= Offices.Notable(
            world, realm, world.CultureOf(realm), OfficeKind.Marshal, camp.Id, year, rng.Fork("captain", year));
        company.Captains.Add(new Captaincy(best.Id, year));
    }

    private static bool HasPost(Figure figure)
    {
        foreach (OfficeHolding held in figure.Offices) if (held.ToYear is null) return true;
        return false;
    }

    private static bool Leads(WorldState world, EntityId figure)
    {
        foreach (FreeCompany company in world.Features.Vassals!.Companies)
        {
            if (company.IsActive && company.CaptainId == figure) return true;
        }

        return false;
    }

    private static bool Fought(WorldState world, War war, int year)
    {
        for (int i = war.BattleIds.Count - 1; i >= 0; i--)
        {
            int fought = world.Battles[war.BattleIds[i]].Year;
            if (fought == year) return true;
            if (fought < year) return false;
        }

        return false;
    }

    private static bool IsHistoric(WorldState world, EntityId realm) => world.History?.WardOf(realm) is not null;

    private static List<Settlement> TownsOf(WorldState world, Civilization realm)
    {
        var towns = new List<Settlement>();
        foreach (Settlement town in world.ActiveSettlementsOf(realm))
        {
            if (town.Tier >= SettlementTier.Village) towns.Add(town);
        }

        return towns;
    }

    private static EntityId[]? Leader(FreeCompany company) =>
        company.CaptainId.IsNone ? null : new[] { company.CaptainId };

    private static string Called(FreeCompany company) => "the " + company.Name;

    private static string NameAt(VassalState state, Settlement town, IRng rng)
    {
        int start = rng.NextInt(Styles.Length);
        string name = string.Empty;
        for (int i = 0; i < Styles.Length; i++)
        {
            name = Styles[(start + i) % Styles.Length] + " of " + town.Name;
            if (!state.Companies.Exists(company => company.Name == name)) return name;
        }

        return name;
    }
}
