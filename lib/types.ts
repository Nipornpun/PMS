export type Booking = {
  id: number;
  guestName: string;
  room: string;
  checkin: string; // ISO date
  checkout: string; // ISO date
  status: "pending" | "confirmed" | "checked_in" | "checked_out" | "canceled";
};
