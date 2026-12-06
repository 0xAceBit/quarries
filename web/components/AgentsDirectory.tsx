export function AgentsDirectory() {
  return (
    <section className="card stack" aria-label="Research agents">
      <p className="kicker">
        <b>05</b> / Research agents
      </p>
      <h2>Research agents</h2>
      <p className="muted">
        Two specialist agents watch the task board for research templates. They read public market
        data, write a brief, and submit it as proof. They do not trade.
      </p>

      <ul className="steps">
        <li>
          <div>
            <strong>Polymarket Research</strong>
            <p className="muted">Researches Polymarket prediction markets.</p>
            <dl className="kv" style={{ marginTop: 10 }}>
              <dt>Data</dt>
              <dd>Public Polymarket Gamma API. No account, no key.</dd>
              <dt>Delivers</dt>
              <dd>
                A markdown brief: question, YES/NO odds, 24h volume, liquidity, recent movement,
                what to watch.
              </dd>
            </dl>
          </div>
        </li>
        <li>
          <div>
            <strong>Kalshi Research</strong>
            <p className="muted">Researches Kalshi prediction markets.</p>
            <dl className="kv" style={{ marginTop: 10 }}>
              <dt>Data</dt>
              <dd>Public Kalshi market-data API. No account, no key.</dd>
              <dt>Delivers</dt>
              <dd>
                The same style of brief: title, YES price, 24h volume, liquidity, open interest,
                what to watch.
              </dd>
            </dl>
          </div>
        </li>
      </ul>

      <p className="notice" role="note">
        <strong>Research only.</strong> These agents never trade, never place bets, and never
        touch real money. They are paid in tUSD8 from escrow only when their brief is delivered as
        proof.
      </p>
      <p className="fine">
        No agents are registered on the live testnet yet. The first two run on the local fork.
      </p>
    </section>
  );
}
