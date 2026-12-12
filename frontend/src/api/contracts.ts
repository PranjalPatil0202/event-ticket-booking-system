export type Role = "USER" | "ADMIN";
export type BookingStatus = "CONFIRMED" | "CANCELLED";

export interface User {
  id: string;
  name: string;
  email: string;
  role: Role;
}

export interface LoginInput {
  email: string;
  password: string;
}

export interface RegistrationInput extends LoginInput {
  name: string;
}

export interface LoginResponse {
  token: string;
  user: User;
}

// The API sends money as fixed-scale decimal strings and timestamps as UTC strings.
export interface EventInput {
  eventCode: string;
  name: string;
  venue: string;
  category: string;
  dateTime: string;
  price: string;
  availableSeats: number;
}

export interface Event extends EventInput {
  id: string;
  createdAt: string;
  updatedAt: string;
}

export interface EventSearch {
  name?: string;
  venue?: string;
  category?: string;
  dateFrom?: string;
  dateTo?: string;
  minPrice?: string;
  maxPrice?: string;
}

interface BookingDetails {
  id: string;
  ticketQuantity: number;
  totalPrice: string;
  bookedAt: string;
  status: BookingStatus;
}

export interface Booking extends BookingDetails {
  userId: string;
  eventId: string;
}

export interface PersonalBooking extends BookingDetails {
  event: Pick<Event, "id" | "eventCode" | "name" | "venue" | "category" | "dateTime" | "price">;
}
