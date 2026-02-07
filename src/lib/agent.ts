import { z } from "zod";
import { createAgentApp } from "@lucid-agents/hono";
import { createAgent } from "@lucid-agents/core";
import { http } from "@lucid-agents/http";
import { payments, paymentsFromEnv } from "@lucid-agents/payments";

const agent = await createAgent({
  name: "crypto-sentiment-agent",
  version: "1.0.0",
  description: "Crypto Fear & Greed Index. Real-time market sentiment, historical trends, and signal analysis.",
})
  .use(http())
  .use(payments({ config: paymentsFromEnv() }))
  .build();

const { app, addEntrypoint } = await createAgentApp(agent);

const FNG = "https://api.alternative.me/fng/";

function classifySignal(value: number): string {
  if (value <= 25) return "Extreme Fear";
  if (value <= 45) return "Fear";
  if (value <= 55) return "Neutral";
  if (value <= 75) return "Greed";
  return "Extreme Greed";
}

// 1. FREE: Overview - current sentiment reading
addEntrypoint({
  key: "overview",
  description: "Free overview of today's Crypto Fear & Greed Index reading",
  input: z.object({}),
  price: "0",
  handler: async () => {
    const res = await fetch(`${FNG}?limit=1&format=json&date_format=us`);
    const data = await res.json();
    const entry = data.data?.[0];
    return {
      output: {
        status: "succeeded",
        name: data.name,
        value: +entry.value,
        classification: entry.value_classification,
        timestamp: entry.timestamp,
      },
    };
  },
});

// 2. PAID: History - recent sentiment history
addEntrypoint({
  key: "history",
  description: "Fear & Greed Index history for the last N days",
  input: z.object({
    days: z.number().min(1).max(365).default(30),
  }),
  price: "0.001",
  handler: async (ctx) => {
    const input = ctx.input as { days: number };
    const res = await fetch(`${FNG}?limit=${input.days}&format=json&date_format=us`);
    const data = await res.json();
    const entries = (data.data || []).map((e: any) => ({
      value: +e.value,
      classification: e.value_classification,
      timestamp: e.timestamp,
    }));
    const values = entries.map((e: any) => e.value);
    const avg = values.length ? +(values.reduce((a: number, b: number) => a + b, 0) / values.length).toFixed(1) : 0;
    return {
      output: {
        status: "succeeded",
        days: input.days,
        count: entries.length,
        average: avg,
        averageClassification: classifySignal(avg),
        current: entries[0],
        history: entries,
      },
    };
  },
});

// 3. PAID: Trend - sentiment trend analysis
addEntrypoint({
  key: "trend",
  description: "Sentiment trend analysis comparing current week vs previous weeks",
  input: z.object({}),
  price: "0.002",
  handler: async () => {
    const res = await fetch(`${FNG}?limit=28&format=json&date_format=us`);
    const data = await res.json();
    const entries = (data.data || []).map((e: any) => +e.value);

    const week1 = entries.slice(0, 7);
    const week2 = entries.slice(7, 14);
    const week3 = entries.slice(14, 21);
    const week4 = entries.slice(21, 28);

    const avg = (arr: number[]) => arr.length ? +(arr.reduce((a, b) => a + b, 0) / arr.length).toFixed(1) : 0;

    const w1Avg = avg(week1);
    const w2Avg = avg(week2);
    const change = +(w1Avg - w2Avg).toFixed(1);

    return {
      output: {
        status: "succeeded",
        thisWeek: { avg: w1Avg, classification: classifySignal(w1Avg) },
        lastWeek: { avg: w2Avg, classification: classifySignal(w2Avg) },
        twoWeeksAgo: { avg: avg(week3), classification: classifySignal(avg(week3)) },
        threeWeeksAgo: { avg: avg(week4), classification: classifySignal(avg(week4)) },
        weekOverWeekChange: change,
        direction: change > 2 ? "improving" : change < -2 ? "declining" : "stable",
      },
    };
  },
});

// 4. PAID: Extremes - historical extreme readings
addEntrypoint({
  key: "extremes",
  description: "Find extreme fear and greed episodes in recent history",
  input: z.object({
    days: z.number().min(30).max(365).default(90),
  }),
  price: "0.002",
  handler: async (ctx) => {
    const input = ctx.input as { days: number };
    const res = await fetch(`${FNG}?limit=${input.days}&format=json&date_format=us`);
    const data = await res.json();
    const entries = (data.data || []).map((e: any) => ({
      value: +e.value,
      classification: e.value_classification,
      timestamp: e.timestamp,
    }));

    const extremeFear = entries.filter((e: any) => e.value <= 10);
    const extremeGreed = entries.filter((e: any) => e.value >= 90);
    const values = entries.map((e: any) => e.value);
    const min = Math.min(...values);
    const max = Math.max(...values);

    return {
      output: {
        status: "succeeded",
        period: `${input.days} days`,
        lowest: { value: min, date: entries.find((e: any) => e.value === min)?.timestamp },
        highest: { value: max, date: entries.find((e: any) => e.value === max)?.timestamp },
        extremeFearDays: extremeFear.length,
        extremeGreedDays: extremeGreed.length,
        extremeFearDates: extremeFear.map((e: any) => ({ value: e.value, date: e.timestamp })),
        extremeGreedDates: extremeGreed.map((e: any) => ({ value: e.value, date: e.timestamp })),
      },
    };
  },
});

// 5. PAID: Signal - buy/sell signal based on contrarian analysis
addEntrypoint({
  key: "signal",
  description: "Contrarian trading signal based on Fear & Greed analysis",
  input: z.object({}),
  price: "0.003",
  handler: async () => {
    const res = await fetch(`${FNG}?limit=14&format=json&date_format=us`);
    const data = await res.json();
    const entries = (data.data || []).map((e: any) => ({
      value: +e.value,
      classification: e.value_classification,
      timestamp: e.timestamp,
    }));
    const current = entries[0].value;
    const avg7 = +(entries.slice(0, 7).reduce((s: number, e: any) => s + e.value, 0) / 7).toFixed(1);
    const avg14 = +(entries.reduce((s: number, e: any) => s + e.value, 0) / entries.length).toFixed(1);
    const momentum = +(avg7 - avg14).toFixed(1);

    let signal: string;
    if (current <= 15) signal = "Strong Buy (Extreme Fear = contrarian opportunity)";
    else if (current <= 30) signal = "Buy (Fear often precedes recovery)";
    else if (current <= 55) signal = "Hold (Neutral sentiment)";
    else if (current <= 75) signal = "Caution (Greed rising)";
    else signal = "Sell signal (Extreme Greed = contrarian warning)";

    return {
      output: {
        status: "succeeded",
        current: { value: current, classification: classifySignal(current) },
        avg7day: avg7,
        avg14day: avg14,
        momentum,
        momentumDirection: momentum > 3 ? "bullish" : momentum < -3 ? "bearish" : "neutral",
        signal,
      },
    };
  },
});

// 6. PAID: Report - comprehensive sentiment report
addEntrypoint({
  key: "report",
  description: "Comprehensive crypto sentiment report with current index, trends, and signals",
  input: z.object({}),
  price: "0.005",
  handler: async () => {
    const [shortRes, longRes] = await Promise.all([
      fetch(`${FNG}?limit=30&format=json&date_format=us`),
      fetch(`${FNG}?limit=90&format=json&date_format=us`),
    ]);
    const shortData = await shortRes.json();
    const longData = await longRes.json();
    const short = (shortData.data || []).map((e: any) => ({ value: +e.value, classification: e.value_classification, timestamp: e.timestamp }));
    const long = (longData.data || []).map((e: any) => +e.value);

    const avg = (arr: number[]) => arr.length ? +(arr.reduce((a, b) => a + b, 0) / arr.length).toFixed(1) : 0;
    const current = short[0];
    const avg7 = avg(short.slice(0, 7).map((e: any) => e.value));
    const avg30 = avg(short.map((e: any) => e.value));
    const avg90 = avg(long);

    return {
      output: {
        status: "succeeded",
        current,
        averages: {
          "7day": avg7,
          "30day": avg30,
          "90day": avg90,
        },
        trend: {
          weekOverMonth: +(avg7 - avg30).toFixed(1),
          monthOver90: +(avg30 - avg90).toFixed(1),
        },
        last7days: short.slice(0, 7),
        low90day: Math.min(...long),
        high90day: Math.max(...long),
      },
    };
  },
});

export { app };
