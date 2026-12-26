using System.Globalization;
using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Events;
using HistoryEngine.Serialization;
using HistoryEngine.World;
using Xunit;

namespace HistoryEngine.Tests;

/// <summary>The learned crafts a settlement held, as the export tells them (#210).</summary>
public sealed class PracticeExportTests
{
    /// <summary>
    /// The holdings and the chronicle are two accounts of the same arrivals and losses. Neither may
    /// know of one the other does not.
    /// </summary>
    [Fact]
    public void EveryHoldingHasItsEventsAndEveryEventItsHolding()
    {
        WorldExport export = HistoryRun.Execute(TestWorlds.Standard(7)).ToExport();
        var names = new DetMap<EntityId, string>();
        foreach (ExportSettlement settlement in export.Settlements) names[settlement.Id] = settlement.Name;

        var arrivals = new List<string>();
        var losses = new List<string>();

        foreach (ExportSettlement settlement in export.Settlements)
        {
            if (settlement.Practices is null) continue;
            Assert.NotEmpty(settlement.Practices);

            int previous = int.MinValue;
            foreach (ExportPractice practice in settlement.Practices)
            {
                Assert.True(practice.SinceYear >= previous, "holdings must read in order of arrival");
                previous = practice.SinceYear;

                string craft = Crafts.Label(practice.Craft);
                string from = practice.FromSettlementId is { } id ? names[id] : "";
                arrivals.Add($"{settlement.Id} {craft} {practice.SinceYear} by {practice.CarrierId} from {from}");

                Assert.Equal(practice.LostYear is null, practice.Loss is null);
                Assert.NotEqual(PracticeLoss.None, practice.Loss);
                Assert.Equal(practice.Origin == PracticeOrigin.Carried, practice.CarrierId is not null);

                if (practice.LostYear is { } lost)
                {
                    losses.Add($"{settlement.Id} {craft} {lost} since {practice.SinceYear}");
                }
            }
        }

        Assert.Equal(
            Told(export, EventKind.PracticeArrived, e =>
                $"{e.Subject} {e.Data!["craft"]} {e.Year} by {e.Object} from {Datum(e, "from")}"),
            arrivals.OrderBy(line => line, StringComparer.Ordinal));
        Assert.Equal(
            Told(export, EventKind.PracticeLost, e =>
                $"{e.Subject} {e.Data!["craft"]} {e.Year} since {Datum(e, "since")}"),
            losses.OrderBy(line => line, StringComparer.Ordinal));

        // The seed must exercise what the test is about.
        Assert.NotEmpty(losses);
        Assert.True(arrivals.Count > losses.Count);
    }

    [Fact]
    public void HoldingsSurviveAWriteAndAReadAndStayOnTheTown()
    {
        WorldExport export = HistoryRun.Execute(TestWorlds.Standard(7)).ToExport();
        string json = WorldExporter.ToJson(export);
        WorldExport read = WorldExporter.FromJson(json);

        Assert.Equal(json, WorldExporter.ToJson(read));
        Assert.Equal(
            export.Settlements.SelectMany(s => s.Practices ?? Array.Empty<ExportPractice>()),
            read.Settlements.SelectMany(s => s.Practices ?? Array.Empty<ExportPractice>()));
        Assert.Contains(export.Settlements, settlement => settlement.Practices is null);

        // A realm holds no craft. What its towns knew is for a reader to work out.
        Assert.DoesNotContain(
            typeof(ExportCivilization).GetProperties(),
            property => property.Name.Contains("Practice", StringComparison.Ordinal)
                || property.Name.Contains("Craft", StringComparison.Ordinal));
    }

    private static IEnumerable<string> Told(
        WorldExport export, EventKind kind, Func<ExportEvent, string> line) =>
        export.Events.Where(e => e.Kind == kind).Select(line).OrderBy(text => text, StringComparer.Ordinal);

    private static string Datum(ExportEvent entry, string key) =>
        entry.Data is not null && entry.Data.TryGetValue(key, out string? value)
            ? string.Create(CultureInfo.InvariantCulture, $"{value}")
            : "";
}
