export const MAIN_ROUTE_ID = 'main'
export type RouteType = 'main' | 'branch'
export interface Trip { id: string; name: string; startDate: string; endDate: string; timeZone: string;
  ownerEmail: string; memberEmails: string[]; calendarId: string | null; driveFolderId: string | null }
export interface Day { date: string; adoptedRouteId: string; lockAt: Date; coverPhotoId: string | null }
export interface Photo { id: string; driveFileId: string; stopId: string | null; uploadedBy: string; createdAt: Date }
export interface Route { id: string; type: RouteType; name: string; parentRouteId: string | null;
  forkAfterStopId: string | null; createdBy: string; createdAt: Date }
export interface Stop { id: string; routeId: string; order: number; name: string; plannedTime: string | null;
  note: string; lat: number | null; lng: number | null; candidateId: string | null;
  originStopId: string | null }
export type StopDraft = Omit<Stop, 'id' | 'routeId'>
export interface Checkin { id: string; routeId: string; stopId: string; userEmail: string; time: Date }
export interface ResolvedStop { stop: Stop; inherited: boolean }
export type PlusAction =
  | { kind: 'add'; routeId: string }
  | { kind: 'forkThenAdd'; sourceRouteId: string; afterStopId: string | null }
