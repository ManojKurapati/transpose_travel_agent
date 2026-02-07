import { NextRequest, NextResponse } from 'next/server';
import Groq from 'groq-sdk';

// --- Hardcoded Data (Keep as "Database") ---

type POI = {
  id: string;
  name: string;
  tier: 'near' | 'mid' | 'far';
  interests: string[];
  duration_hr: number;
  cost: 'low' | 'medium' | 'high';
};

const POIS: POI[] = [
  { id: '1', name: 'Dubai Mall', tier: 'near', interests: ['shopping', 'food'], duration_hr: 2, cost: 'medium' },
  { id: '2', name: 'Burj Khalifa', tier: 'near', interests: ['culture', 'adventure'], duration_hr: 1.5, cost: 'high' },
  { id: '3', name: 'Al Fahidi Historic District', tier: 'mid', interests: ['culture', 'history'], duration_hr: 1.5, cost: 'low' },
  { id: '4', name: 'Gold Souk', tier: 'mid', interests: ['shopping', 'culture'], duration_hr: 1.0, cost: 'medium' },
  { id: '5', name: 'Jumeirah Beach', tier: 'far', interests: ['relax', 'food'], duration_hr: 2.0, cost: 'low' },
  { id: '6', name: 'Museum of the Future', tier: 'mid', interests: ['culture', 'tech'], duration_hr: 2.0, cost: 'high' },
  { id: '7', name: 'Dubai Frame', tier: 'mid', interests: ['culture', 'view'], duration_hr: 1.0, cost: 'medium' },
  { id: '8', name: 'Global Village', tier: 'far', interests: ['culture', 'shopping', 'food'], duration_hr: 3.0, cost: 'low' },
  { id: '9', name: 'Desert Safari', tier: 'far', interests: ['adventure', 'food'], duration_hr: 4.0, cost: 'medium' },
  { id: '10', name: 'Mall of the Emirates', tier: 'mid', interests: ['shopping', 'adventure'], duration_hr: 2.5, cost: 'medium' },
];

// --- Fake Agent Tools ---

// 1. plannerTool
function plannerTool(interests: string[], timeAvailable: number, budget: string): POI[] {
  const normalizedInterests = interests.map(i => i.toLowerCase());
  const candidates = POIS.filter(poi => {
    // Relaxed matching: just match one interest
    const interestMatch = poi.interests.some(i => normalizedInterests.includes(i));

    // Simple budget logic
    let budgetMatch = true;
    if (budget === 'low') {
      budgetMatch = poi.cost !== 'high';
    }
    // Medium can access everything for this demo context

    return interestMatch && budgetMatch;
  });

  // Return top 5 to fit in context window context
  return candidates.slice(0, 5);
}

// 2. trafficTool
function trafficTool(): { travel_time_min: number; risk_level: 'low' | 'medium' | 'high'; reason: string } {
  const currentHour = new Date().getHours();
  // Simple heuristic
  let risk: 'low' | 'medium' | 'high' = 'low';
  let reason = 'Roads are clear.';

  if (currentHour >= 8 && currentHour <= 10) {
    risk = 'high';
    reason = 'Morning rush hour traffic on Sheikh Zayed Road.';
  } else if (currentHour >= 17 && currentHour <= 20) {
    risk = 'high';
    reason = 'Evening rush hour. Expect delays downtown.';
  } else if (currentHour > 20) {
    risk = 'low';
    reason = 'Late evening, traffic is flowing smoothly.';
  } else {
    risk = 'medium';
    reason = 'Moderate traffic flow.';
  }

  return {
    travel_time_min: risk === 'high' ? 60 : risk === 'medium' ? 45 : 30,
    risk_level: risk,
    reason
  };
}

// 3. bufferTool
function bufferTool(transitTimeHrs: number): { required_buffer_hr: number; advice: string } {
  if (transitTimeHrs < 6) {
    return { required_buffer_hr: 2.0, advice: 'Tight connection. Minimal buffer enforced.' };
  } else {
    return { required_buffer_hr: 3.0, advice: 'Standard layover buffer applied.' };
  }
}

// --- Orchestrator w/ LLM ---

const groq = new Groq({
  apiKey: process.env.GROQ_API_KEY,
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { time_available_hours, interests, budget } = body;

    // 1. Run Tools
    const candidates = plannerTool(interests || [], time_available_hours, budget);
    const traffic = trafficTool();
    const buffer = bufferTool(time_available_hours);

    // 2. Construct LLM Context
    const systemPrompt = `
      You are an expert transit orchestrator for Dubai.
      Your goal is to build the BEST itinerary for a user on a layover, but NEVER miss the flight.
      
      You have access to the following real-time tool outputs:
      - Traffic: ${JSON.stringify(traffic)}
      - Safety Buffer Required: ${JSON.stringify(buffer)}
      - Candidate Activities: ${JSON.stringify(candidates)}
      
      User Constraints:
      - Total Time Available: ${time_available_hours} hours.
      - Interests: ${interests.join(', ')}.
      - Budget: ${budget}.
      
      Instructions:
      1. Calculate "Usable Time" = Total Time - (Taxi Time * 2) - Buffer.
         (Taxi Time is ${traffic.travel_time_min} minutes each way).
      2. As the orchestrator, select activities from Candidates that fit within Usable Time.
      3. If Traffic is HIGH, be conservative. Remove "Far" activities unless essential.
      4. Generate a JSON response with:
         - "summary": A catchy 1-sentence summary.
         - "confidence_score": Integer 0-100 based on risk.
         - "traffic_status": The traffic reason provided.
         - "timeline": An array of strings describing the schedule. 
           Format: "HH:MM Activity Name". Start at 00:00 (relative time).
           Include "Arrival", "Taxi to City", [activities], "Taxi to Airport", "Buffer/Security".
         - "alerts": List of specific warnings or agent decisions (e.g., "Skipped Global Village due to high traffic risk").
      
      Return ONLY valid JSON.
    `;

    // 3. Call LLM (Try/Catch wrapper)
    try {
      if (!process.env.GROQ_API_KEY) throw new Error('No API Key');

      const chatCompletion = await groq.chat.completions.create({
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: 'Generate the itinerary.' }
        ],
        model: 'mixtral-8x7b-32768',
        temperature: 0.1,
        response_format: { type: 'json_object' },
      });

      const llmContent = chatCompletion.choices[0]?.message?.content;
      if (!llmContent) throw new Error('No content from LLM');

      const jsonStart = llmContent.indexOf('{');
      const jsonEnd = llmContent.lastIndexOf('}');
      const jsonString = llmContent.substring(jsonStart, jsonEnd + 1);
      const result = JSON.parse(jsonString);

      return NextResponse.json({ ...result, orchestration_mode: 'AI' });

    } catch (llmError) {
      console.warn('LLM Orchestration failed, switching to Fallback logic:', llmError);

      // --- Fallback Deterministic Logic ---
      // 1. Calculate usable time
      const transit_overhead = (traffic.travel_time_min / 60) * 2;
      const activity_time = candidates.reduce((sum, p) => sum + p.duration_hr, 0);
      const total_required = activity_time + transit_overhead + buffer.required_buffer_hr;

      let finalPlan = [...candidates];
      let adjustments: string[] = [];

      // Prune if over time
      if (total_required > time_available_hours) {
        if (traffic.risk_level === 'high') {
          const farIdx = finalPlan.findIndex(p => p.tier === 'far');
          if (farIdx !== -1) {
            adjustments.push(`Removed ${finalPlan[farIdx].name} due to high traffic risk.`);
            finalPlan.splice(farIdx, 1);
          }
        }

        while (finalPlan.length > 0) {
          const curActTime = finalPlan.reduce((sum, p) => sum + p.duration_hr, 0);
          const curTotal = curActTime + transit_overhead + buffer.required_buffer_hr;
          if (curTotal <= time_available_hours) break;
          const removed = finalPlan.pop();
          if (removed) adjustments.push(`Removed ${removed.name} to fit strictly within ${time_available_hours}h window.`);
        }
      }

      // Generate Timeline
      let currentTime = 0;
      const timeline: string[] = [];
      timeline.push(`00:00 - 00:30: Customs & Exit Airport`);
      currentTime += 30;
      timeline.push(`${formatTime(currentTime)} - ${formatTime(currentTime + traffic.travel_time_min)}: Taxi to city (${traffic.risk_level})`);
      currentTime += traffic.travel_time_min;

      finalPlan.forEach(poi => {
        const durationMin = poi.duration_hr * 60;
        timeline.push(`${formatTime(currentTime)} - ${formatTime(currentTime + durationMin)}: ${poi.name}`);
        currentTime += durationMin;
      });

      timeline.push(`${formatTime(currentTime)} - ${formatTime(currentTime + traffic.travel_time_min)}: Return to DXB`);
      currentTime += traffic.travel_time_min;
      const bufferMin = buffer.required_buffer_hr * 60;
      timeline.push(`${formatTime(currentTime)} - ${formatTime(currentTime + bufferMin)}: Security & Boarding`);

      return NextResponse.json({
        summary: `Safe ${time_available_hours}h Dubai transit plan (Fallback Mode).`,
        confidence_score: 85,
        timeline,
        alerts: adjustments.length > 0 ? adjustments : ["None. Smooth sailing!"],
        traffic_status: traffic.reason,
        orchestration_mode: 'Fallback'
      });
    }

  } catch (error) {
    console.error('Critical Error:', error);
    return NextResponse.json({ error: 'System Failure' }, { status: 500 });
  }
}

function formatTime(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = Math.floor(minutes % 60);
  return `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}`;
}
