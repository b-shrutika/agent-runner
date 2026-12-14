import { useCallback, useEffect, useState } from 'react';
import Api from './api';
import './App.css';

const DEMOS = [
  {
    label: 'Quick job',
    body: {
      name: 'quick job',
      steps: [
        { type: 'wait', payload: { ms: 1000 } },
        { type: 'fetch_url', payload: { url: 'https://example.com' } },
        { type: 'send_email', payload: { to: 'a@b.com', subject: 'hi', body: 'hello' } }
      ]
    }
  },
  {
    label: 'Long job (kill a worker!)',
    body: {
      name: 'long job',
      steps: Array.from({ length: 6 }, () => ({ type: 'wait', payload: { ms: 3000 } }))
    }
  },
  {
    label: 'Approval job',
    body: {
      name: 'approval job',
      steps: [
        { type: 'wait', payload: { ms: 1000 } },
        { type: 'approval' },
        { type: 'send_email', payload: { to: 'boss@test.com', subject: 'approved', body: 'go' } }
      ]
    }
  },
  {
    label: 'Crash-window job (kills a worker)',
    body: {
      name: 'crash-window job',
      steps: [
        { type: 'wait', payload: { ms: 1000 } },
        {
          type: 'send_email',
          payload: { to: 'a@b.com', subject: 'hi', body: 'hello', crashAfterSend: true }
        },
        { type: 'wait', payload: { ms: 1000 } }
      ]
    }
  },
    {
    label: 'AI agent job',
    body: {
      name: 'ai agent job',
      steps: [
        { type: 'fetch_url', payload: { url: 'https://example.com' } },
        {
          type: 'ask_llm',
          payload: {
            prompt: 'Return JSON with a "summary" key that summarizes this page: {{prev}}',
            expectJson: true
          },
          maxAttempts: 5
        },
        { type: 'approval' },
        {
          type: 'send_email',
          payload: { to: 'me@test.com', subject: 'Page summary', body: '{{step:1}}' }
        }
      ]
    }
  }
];

const STATUS_ORDER = ['queued', 'running', 'paused', 'waiting_approval', 'done', 'failed'];

function Badge({ status }) {
  return <span className={`badge ${status}`}>{status.replace('_', ' ')}</span>;
}

function Stats({ stats }) {
  const counts = Object.fromEntries(stats.map((s) => [s._id, s.count]));
  return (
    <div className="stats">
      {STATUS_ORDER.map((s) => (
        <div key={s} className="stat">
          <div className="stat-num">{counts[s] || 0}</div>
          <Badge status={s} />
        </div>
      ))}
    </div>
  );
}

function JobTable({ jobs, selectedId, onSelect }) {
  return (
    <table>
      <thead>
        <tr>
          <th>Name</th>
          <th>Status</th>
          <th>Worker</th>
          <th>Updated</th>
        </tr>
      </thead>
      <tbody>
        {jobs.map((j) => (
          <tr
            key={j._id}
            className={j._id === selectedId ? 'selected' : ''}
            onClick={() => onSelect(j._id)}
          >
            <td>{j.name}</td>
            <td>
              <Badge status={j.status} />
            </td>
            <td className="muted">{j.leaseOwner || '-'}</td>
            <td className="muted">{new Date(j.updatedAt).toLocaleTimeString()}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function JobDetail({ detail, onAction }) {
  if (!detail) return <p className="muted">Click a job to see its steps.</p>;
  const { job, steps } = detail;

  return (
    <div>
      <h2>{job.name}</h2>
      <p className="muted">{job._id}</p>

      <div className="actions">
        {(job.status === 'queued' || job.status === 'running') && (
          <button onClick={() => onAction(Api.pause, job._id)}>Pause</button>
        )}
        {job.status === 'paused' && (
          <button onClick={() => onAction(Api.resume, job._id)}>Resume</button>
        )}
        {job.status === 'waiting_approval' && (
          <>
            <button className="ok" onClick={() => onAction(Api.approve, job._id)}>
              Approve
            </button>
            <button className="bad" onClick={() => onAction(Api.reject, job._id)}>
              Reject
            </button>
          </>
        )}
      </div>

      {job.pauseRequested && <p className="muted">pause requested, will pause after the current step</p>}
      {job.error && <p className="error">{job.error}</p>}

      <ol className="timeline">
        {steps.map((s) => (
          <li key={s._id} className={`step ${s.status}`}>
            <div className="step-head">
              <strong>
                {s.index}. {s.type}
              </strong>
              <Badge status={s.status} />
              <span className="muted">attempts: {s.attempts}</span>
            </div>
            {s.error && <div className="error">{s.error}</div>}
            {s.result && <pre>{JSON.stringify(s.result, null, 1)}</pre>}
          </li>
        ))}
      </ol>
    </div>
  );
}

export default function App() {
  const [jobs, setJobs] = useState([]);
  const [stats, setStats] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [detail, setDetail] = useState(null);
  const [error, setError] = useState('');

  const refresh = useCallback(async () => {
    try {
      const [j, s] = await Promise.all([Api.listJobs(), Api.stats()]);
      setJobs(j);
      setStats(s);
      if (selectedId) setDetail(await Api.getJob(selectedId));
      setError('');
    } catch (err) {
      setError(err.message);
    }
  }, [selectedId]);

  useEffect(() => {
    refresh();
    const timer = setInterval(refresh, 2000);
    return () => clearInterval(timer);
  }, [refresh]);

  async function act(fn, ...args) {
    try {
      await fn(...args);
      await refresh();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div className="app">
      <header>
        <h1>Agent Runner</h1>
        <div className="demos">
          {DEMOS.map((d) => (
            <button key={d.label} onClick={() => act(Api.createJob, d.body)}>
              + {d.label}
            </button>
          ))}
        </div>
      </header>

      {error && <div className="banner">{error}</div>}
      <Stats stats={stats} />

      <main>
        <section>
          <JobTable jobs={jobs} selectedId={selectedId} onSelect={setSelectedId} />
        </section>
        <section>
          <JobDetail detail={selectedId ? detail : null} onAction={act} />
        </section>
      </main>
    </div>
  );
}
