
'use client';

import { useState } from 'react';

export default function Home() {
  const [timeAvailable, setTimeAvailable] = useState(6);
  const [budget, setBudget] = useState('medium');
  const [interests, setInterests] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<any>(null);

  const interestOptions = ['Shopping', 'Culture', 'Food', 'Adventure', 'Relax', 'History'];

  const toggleInterest = (interest: string) => {
    setInterests(prev =>
      prev.includes(interest)
        ? prev.filter(i => i !== interest)
        : [...prev, interest]
    );
  };

  const handleOrchestrate = async () => {
    setLoading(true);
    setResult(null);
    try {
      const res = await fetch('/api/plan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          time_available_hours: Number(timeAvailable),
          interests,
          budget
        })
      });
      const data = await res.json();
      setResult(data);
    } catch (e) {
      console.error(e);
      alert('Orchestration failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="container">
      <div className="card">
        <h1>Antigravity</h1>
        <p className="subtitle">Agentic Dubai Transit Orchestrator</p>

        <form onSubmit={(e) => { e.preventDefault(); handleOrchestrate(); }}>
          <div className="form-group">
            <label>Time Available (Hours)</label>
            <input
              type="number"
              min="3"
              max="24"
              value={timeAvailable}
              onChange={(e) => setTimeAvailable(Number(e.target.value))}
            />
          </div>

          <div className="form-group">
            <label>Budget Level</label>
            <div className="chip-group">
              {['low', 'medium', 'high'].map(b => (
                <div
                  key={b}
                  className={`chip ${budget === b ? 'selected' : ''}`}
                  onClick={() => setBudget(b)}
                  style={{ textTransform: 'capitalize' }}
                >
                  {b}
                </div>
              ))}
            </div>
          </div>

          <div className="form-group">
            <label>Interests (Select max 3)</label>
            <div className="chip-group">
              {interestOptions.map(i => (
                <div
                  key={i}
                  className={`chip ${interests.includes(i) ? 'selected' : ''}`}
                  onClick={() => {
                    if (interests.length >= 3 && !interests.includes(i)) return;
                    toggleInterest(i);
                  }}
                >
                  {i}
                </div>
              ))}
            </div>
          </div>

          <button
            type="submit"
            className="btn-primary"
            disabled={loading}
          >
            {loading ? 'Orchestrating Agents...' : 'Initialize Planner'}
          </button>
        </form>
      </div>

      {result && (
        <div className="card fade-in" style={{ marginTop: '2rem' }}>
          <div className="result-header">
            <div>
              <h2 style={{ fontSize: '1.5rem', marginBottom: '0.5rem' }}>Travel Plan</h2>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <p style={{ color: 'var(--text-muted)' }}>{result.summary}</p>
                {result.orchestration_mode && (
                  <span style={{
                    fontSize: '0.7rem',
                    padding: '2px 6px',
                    borderRadius: '4px',
                    background: result.orchestration_mode === 'AI' ? '#03dac6' : '#cf6679',
                    color: '#000',
                    fontWeight: 700
                  }}>
                    {result.orchestration_mode === 'AI' ? 'AI POWERED' : 'FALLBACK MODE'}
                  </span>
                )}
              </div>
            </div>
            <div style={{ textAlign: 'right' }}>
              <div className="score">{result.confidence_score}%</div>
              <div className="score-label">Confidence</div>
            </div>
          </div>

          {result.traffic_status && (
            <div className="traffic-status">
              🚦 Traffic Update: {result.traffic_status}
            </div>
          )}

          <div className="timeline">
            {result.timeline.map((item: string, idx: number) => (
              <div key={idx} className="timeline-item">
                {item}
              </div>
            ))}
          </div>

          {result.alerts && result.alerts.length > 0 && result.alerts[0] !== "None. Smooth sailing!" && (
            <div className="alert-box">
              <strong>⚠️ Agent Alerts:</strong>
              <ul style={{ paddingLeft: '1.2rem', marginTop: '0.5rem' }}>
                {result.alerts.map((a: string, idx: number) => (
                  <li key={idx}>{a}</li>
                ))}
              </ul>
            </div>
          )}

          <p style={{ marginTop: '1.5rem', fontSize: '0.85rem', color: 'var(--text-muted)', textAlign: 'center' }}>
            "I’ll alert you if traffic conditions change."
          </p>
        </div>
      )}
    </main>
  );
}
