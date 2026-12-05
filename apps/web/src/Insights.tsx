import React from 'react';
import { Clock3, Coins, Repeat2, Star } from 'lucide-react';
import { money, mins, title, type Item } from './client.ts';
export function Insights({ s }: { s: Item }) {
  const a = s.analytics,
    t = a.totals,
    percent = (n: number, d: number) => (d ? Math.round((n * 100) / d) + '%' : '—');
  const max = Math.max(1, ...a.hours.map((x: Item) => x.journeys));
  return (
    <>
      <div className="metric-grid four">
        {[
          ['Average quoted fare', Number(t.booked) ? money(t.mean_fare) : '—', Coins],
          ['Average pickup time', a.pickup.seconds != null ? mins(a.pickup.seconds) : '—', Clock3],
          ['Repeat passengers', percent(a.acquired.repeated, a.acquired.booked), Repeat2],
          ['Average rating', t.avg_rating ? Number(t.avg_rating).toFixed(1) : '—', Star],
        ].map(([name, value, I]: any) => (
          <div className="metric" key={name}>
            <I size={17} />
            <small>{name}</small>
            <strong>{value}</strong>
          </div>
        ))}
      </div>
      <div className="split">
        <section className="card padded">
          <h2>Bookings by hour</h2>
          <p>All bookings, grouped by UK local time.</p>
          <div
            className="bar-chart"
            role="img"
            aria-label={
              a.hours.map((h: Item) => h.hour + ' hours: ' + h.journeys + ' bookings').join(', ') ||
              'No bookings yet'
            }
          >
            {Array.from({ length: 24 }, (_, h) => {
              const n = a.hours.find((x: Item) => x.hour === h)?.journeys || 0;
              return (
                <div key={h} title={h + ':00 · ' + n + ' bookings'}>
                  <i style={{ height: n ? Math.max(3, (n / max) * 95) + '%' : '1px' }} />
                </div>
              );
            })}
          </div>
          <div className="axis">
            <small>00:00</small>
            <small>06:00</small>
            <small>12:00</small>
            <small>18:00</small>
            <small>23:00</small>
          </div>
        </section>
        <section className="card padded">
          <h2>Service performance</h2>
          {[
            ['Registered passengers', a.acquired.customers],
            ['Completed trips', Number(t.completed)],
            ['Completion rate', percent(t.completed, t.booked)],
            ['Cancellation rate', percent(t.cancelled, t.booked)],
            ['Offer acceptance rate', percent(a.offers.accepted, a.offers.issued)],
            ['Gross completed fares', money(Number(t.gross_fares))],
            ['Tips after refunds', money(Number(t.tips))],
          ].map(([k, v]) => (
            <div className="kv" key={k}>
              <span>{k}</span>
              <b>{v}</b>
            </div>
          ))}
        </section>
      </div>
      <div className="split below">
        <section className="card padded">
          <h2>Daily bookings and revenue</h2>
          {a.days.length ? (
            <table>
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Bookings</th>
                  <th>Gross fares</th>
                  <th>Net commission</th>
                </tr>
              </thead>
              <tbody>
                {a.days.map((v: Item) => (
                  <tr key={v.day}>
                    <td>{v.day}</td>
                    <td>{v.journeys}</td>
                    <td>{money(Number(v.gross))}</td>
                    <td>{money(Number(v.commission))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p>No bookings recorded.</p>
          )}
        </section>
        <section className="card padded">
          <h2>Bookings by pickup borough</h2>
          {a.areas.length ? (
            a.areas.map((v: Item) => (
              <div className="kv" key={v.area}>
                <span>{title(v.area)}</span>
                <b>{v.journeys}</b>
              </div>
            ))
          ) : (
            <p>No bookings recorded.</p>
          )}
        </section>
      </div>
    </>
  );
}
