// Explicit response contracts for the HTTP assertions. Supertest's body is any;
// tests still enforce status, fixture values, and returned field assertions.
export interface LoginResponse {
  accessToken: string;
  role: string;
}
export interface IdResponse {
  id: string;
}
export interface WorkspaceResponse extends IdResponse {
  name: string;
  slug: string;
}
export interface BrandResponse {
  brand: { photo: string; logo?: string; gallery?: string[] };
}
export interface CatalogResponse {
  services?: IdResponse[];
}
export interface ProfileResponse {
  role: string;
  memberships: { role: string }[];
}
export interface BookingEnabledResponse {
  bookingEnabled: boolean;
}
export interface AvailabilityResponse {
  date: string;
  slots: string[];
}
export interface BookingResponse extends IdResponse {
  workspace: { slug: string };
}
export interface OperationsResponse {
  cash: { netCents: number };
  ledger: IdResponse[];
}
