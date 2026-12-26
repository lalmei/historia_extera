using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Events;
using HistoryEngine.Serialization;
using HistoryEngine.Systems;
using HistoryEngine.Terrain;
using HistoryEngine.World;
using Xunit;

namespace HistoryEngine.Tests;

/// <summary>A relationship keeps how it stood in the years before it last changed (#190).</summary>
public sealed class BondHistoryTests
{
    private static readonly EntityId Town = EntityId.Settlement(2);

    /// <summary>
    /// The betrayal clears the obligation after the change has been written. The state set aside must
    /// still owe it, and the present one must not.
    /// </summary>
    [Fact]
    public void ABetrayalLeavesWhatStoodBeforeItUntouched()
    {
        Figure betrayed = Person(0, "Alda"), betrayer = Person(1, "Bera");

        LifeStories.AddPatronage(betrayer, betrayed, 10, Town);
        FigureBond bond = Assert.Single(betrayed.Bonds);
        Assert.Empty(bond.Earlier);
        (double owed, double trust) = (bond.Obligation, bond.Trust);
        Assert.True(owed > 0);

        LifeStories.AddRivalry(betrayed, betrayer, 14, EventKind.OfficeRevoked, Town, 0.2, betrayed.Id);
        double grievance = bond.Grievance;

        LifeStories.Betray(betrayer, betrayed, 21, EventKind.FriendshipBetrayed, Town, 1.0);

        Assert.Equal(new[] { 10, 14 }, bond.Earlier.Select(state => state.Year));

        BondState first = bond.Earlier[0];
        Assert.Equal(BondKind.Client, first.Kinds);
        Assert.Equal(BondCause.Patronage, first.Cause);
        Assert.Equal(EventKind.OfficeGranted, first.EventKind);
        Assert.Equal((owed, trust, 0.0), (first.Obligation, first.Trust, first.Grievance));

        BondState second = bond.Earlier[1];
        Assert.True(second.Kinds.HasFlag(BondKind.Client | BondKind.Rival));
        Assert.False(second.Kinds.HasFlag(BondKind.Betrayer));
        Assert.Equal(EventKind.OfficeRevoked, second.EventKind);
        Assert.Equal(grievance, second.Grievance);
        Assert.True(second.Obligation > 0);

        Assert.Equal(21, bond.LastChangedYear);
        Assert.True(bond.Kinds.HasFlag(BondKind.Betrayer));
        Assert.Equal(0.0, bond.Obligation);
    }

    [Fact]
    public void AViolentDeathFrightensOnlyFromItsOwnYear()
    {
        WorldState world = HistoryRun.Execute(TestWorlds.Small()).World;
        int year = world.EndYear;
        Figure[] pair = world.Figures
            .Where(figure => figure.IsAlive && figure.Bonds.Count > 0)
            .SelectMany(figure => world.Figures
                .Where(other => other.IsAlive && other.Id != figure.Id
                    && LifeStories.BondTo(figure, other.Id) is null
                    && LifeStories.BondTo(other, figure.Id) is null)
                .Select(other => new[] { figure, other }))
            .First();
        (Figure survivor, Figure deceased) = (pair[0], pair[1]);

        LifeStories.AddPatronage(deceased, survivor, year, Town);
        FigureBond bond = LifeStories.BondTo(survivor, deceased.Id)!;
        LifeStories.Bereave(world, deceased, new[] { survivor }, year + 3, DeathCause.Assassination);

        BondState before = Assert.Single(bond.Earlier);
        Assert.Equal(year, before.Year);
        Assert.Equal(BondCause.Patronage, before.Cause);
        Assert.Equal(0.0, before.Fear);
        Assert.Equal(0.18, bond.Fear, 9);
        Assert.Equal(BondCause.Bereavement, bond.LastCause);
    }

    [Fact]
    public void SeveralChangesInOneYearLeaveTheStateTheYearEndedOn()
    {
        Figure first = Person(0, "Alda"), second = Person(1, "Bera");

        LifeStories.AddRivalry(first, second, 10, EventKind.OfficeRevoked, Town, 0.5, first.Id);
        LifeStories.Reconcile(first, second, 10, EventKind.OfficeGranted, Town, 0.2, warmly: true);
        FigureBond bond = Assert.Single(first.Bonds);
        Assert.Empty(bond.Earlier);
        double left = bond.Grievance;

        LifeStories.Heartbreak(first, second, 15, EventKind.FigureMarried, Town);
        LifeStories.Embitter(first, second, 15, EventKind.OfficeRevoked, first.Id, Town, 0.1);

        BondState state = Assert.Single(bond.Earlier);
        Assert.Equal(10, state.Year);
        Assert.Equal(left, state.Grievance);
        Assert.Equal(EventKind.OfficeGranted, state.EventKind);
    }

    /// <summary>
    /// Run a year at a time and noted at the end of chosen years, a world's relationships are the ones
    /// a reader rebuilds from the finished export.
    /// </summary>
    [Fact]
    public void TheExportRebuildsEveryRelationshipAsItStood()
    {
        WorldConfig config = TestWorlds.Standard(42);
        int[] chosen = { 40, 90, 150, 210, 299 };
        var noted = new DetMap<int, List<string>>();

        var terrain = new CountingTerrainSampler(new ProceduralTerrainSampler(
            config.Seed, config.Bounds, config.Terrain, config.EastWestPeriodic));
        WorldState world = WorldBuilder.Create(config, terrain);
        var simulator = new Simulator();
        simulator.Run(world, (year, _) =>
        {
            if (Array.IndexOf(chosen, year) >= 0) noted[year] = Standing(world);
        });

        WorldExport export = WorldExporter.FromJson(
            WorldExporter.ToJson(WorldExporter.Build(world, simulator, terrain.SampleCount, terrain)));

        foreach (int year in chosen) Assert.Equal(noted[year], Rebuilt(export, year));

        int states = 0;
        foreach (ExportFigure figure in export.Figures)
        {
            foreach (ExportBond bond in figure.Bonds ?? Array.Empty<ExportBond>())
            {
                if (bond.Earlier is null)
                {
                    Assert.Equal(bond.SinceYear, bond.LastChangedYear);
                    continue;
                }

                Assert.Equal(bond.SinceYear, bond.Earlier[0].Year);
                int previous = int.MinValue;
                foreach (ExportBondState state in bond.Earlier)
                {
                    Assert.True(state.Year > previous && state.Year < bond.LastChangedYear);
                    previous = state.Year;
                    states++;
                }
            }
        }

        Assert.True(states > 1000);
    }

    private static List<string> Standing(WorldState world)
    {
        var lines = new List<string>();
        foreach (Figure figure in world.Figures)
        {
            foreach (FigureBond bond in figure.Bonds)
            {
                lines.Add(Line(
                    figure.Id, bond.OtherId, bond.LastChangedYear, bond.LastCause, bond.LastEventKind,
                    bond.Kinds, bond.Affection, bond.Trust, bond.Obligation, bond.Fear, bond.Grievance));
            }
        }

        return lines;
    }

    private static List<string> Rebuilt(WorldExport export, int year)
    {
        var lines = new List<string>();
        foreach (ExportFigure figure in export.Figures)
        {
            foreach (ExportBond bond in figure.Bonds ?? Array.Empty<ExportBond>())
            {
                if (bond.SinceYear > year) continue;

                if (bond.LastChangedYear <= year)
                {
                    lines.Add(Line(
                        figure.Id, bond.OtherId, bond.LastChangedYear, bond.LastCause, bond.LastEventKind,
                        Flags(bond.Kinds), bond.Affection, bond.Trust, bond.Obligation, bond.Fear, bond.Grievance));
                    continue;
                }

                ExportBondState state = bond.Earlier!.Last(earlier => earlier.Year <= year);
                lines.Add(Line(
                    figure.Id, bond.OtherId, state.Year, state.Cause, state.SourceKind, Flags(state.Kinds),
                    state.Affection ?? 0, state.Trust ?? 0, state.Obligation ?? 0, state.Fear ?? 0,
                    state.Grievance ?? 0));
            }
        }

        return lines;
    }

    private static BondKind Flags(IReadOnlyList<BondKind>? kinds) =>
        (kinds ?? Array.Empty<BondKind>()).Aggregate(BondKind.None, (all, kind) => all | kind);

    private static string Line(
        EntityId owner, EntityId other, int year, BondCause cause, EventKind source, BondKind kinds,
        params double[] readings) =>
        $"{owner} {other} {year} {cause} {source} {kinds} "
        + string.Join(' ', readings.Select(reading => RoundedDoubleJsonConverter.Round(reading) + 0.0));

    private static Figure Person(int id, string name) => new(
        EntityId.Figure(id), EntityId.Civilization(0), EntityId.Culture(0), name, Sex.Female, 0);
}
