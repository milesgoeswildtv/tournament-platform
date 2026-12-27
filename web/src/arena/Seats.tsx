import type { ReactNode } from 'react';
import { Icon } from '../ui/Icon';
import { teamNames, type Category, type Team } from './catalog';
import s from './arena.module.css';

interface Seat {
  name: string;
  status: string;
}

export function SeatGroup({ title, capacity, seats = [], team, hidden = false }: {
  title: string;
  capacity: number;
  seats?: readonly Seat[];
  team?: Team;
  hidden?: boolean;
}) {
  return (
    <section className={`${s.seatGroup} ${hidden ? s.neutral : ''}`} data-team={team}>
      <div className={s.seatHead}>
        <h2>{title}</h2>
        <span className={s.micro}>{seats.length} / {capacity}</span>
      </div>
      <ul className={s.seats}>
        {Array.from({ length: capacity }, (_, index) => (
          <li key={index} className={s.seat}>
            <Icon name={hidden ? 'lock' : 'profile'} size={15} />
            <span>{seats[index]?.name ?? `Open seat ${index + 1}`}</span>
            <small>{seats[index]?.status ?? 'Open'}</small>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function ArenaSeats({ category, carmine, ice, competitors, saboteurs, children }: {
  category: Category;
  carmine?: readonly Seat[];
  ice?: readonly Seat[];
  competitors?: readonly Seat[];
  saboteurs?: readonly Seat[];
  children?: ReactNode;
}) {
  if (category.id !== 'sabotage') {
    return <SeatGroup title="Competitors" capacity={category.competitorSeats} seats={competitors} />;
  }
  return (
    <div className={s.stack}>
      <div className={s.twoColumns}>
        <SeatGroup title={teamNames.carmine} team="carmine" capacity={3} seats={carmine} />
        <SeatGroup title={teamNames.ice} team="ice" capacity={3} seats={ice} />
      </div>
      <SeatGroup title="Saboteurs" capacity={category.saboteurSeats} seats={saboteurs} hidden />
      {children}
    </div>
  );
}
