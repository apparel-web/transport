export type Language = 'en' | 'ar';

export type Priority = 'low' | 'medium' | 'high' | 'urgent';
export type TicketStatus =
  | 'pending'
  | 'in_progress'
  | 'approved'
  | 'completed'
  | 'rejected'
  | 'cancelled';
export type WorkflowStage =
  | 'ticket_raised'
  | 'handed_over_to_origin_facilitating'
  | 'driver_assigned'
  | 'handed_over_by_facilitating_to_driver'
  | 'collected_by_driver'
  | 'dropoff_facilitating'
  | 'pod_pending'
  | 'closed';
export type UserRole = 'admin' | 'manager' | 'operator' | 'driver' | 'store_manager';

export interface EmployeeInfo {
  employeeId: string;
  fullName: string;
  designation: string;
  mobile: string;
}

export interface HandoverDetails extends EmployeeInfo {
  handedOverAt: string;
}

export interface TaskConfirmation {
  confirmed: boolean;
  confirmedAt: string;
  confirmedByName: string;
  confirmedByEmployeeId?: string;
  note?: string;
}

export interface TicketTaskConfirmations {
  /** Origin Facilitating Store confirms receiving goods from Origin Store */
  originFacReceived?: TaskConfirmation;
  /** Physical Goods Collected — Origin Store / Origin Fac. Store confirms goods collected by driver */
  pickupStoreConfirmed?: TaskConfirmation;
  /** Physical Goods Collected — Assigned Driver confirms goods received */
  pickupDriverConfirmed?: TaskConfirmation;
  /** Assigned Driver confirms goods delivered (to Dest. Fac. Store if enabled, else Final Destination) */
  driverDelivered?: TaskConfirmation;
  /** Dest. Facilitating Store confirms goods received from Driver */
  destFacReceived?: TaskConfirmation;
  /** Dest. Facilitating Store confirms goods delivered to Final Destination */
  destFacDeliveredToFinal?: TaskConfirmation;
  /** Final Destination Store confirms goods received (POD Complete) */
  destFinalReceived?: TaskConfirmation;
}

export type TicketTaskKey = keyof TicketTaskConfirmations;

export interface TicketLogEntry {
  id: string;
  step: string;
  actorName: string;
  actorRole: string;
  actorEmployeeId?: string;
  timestamp: string;
  note?: string;
}

export interface MovementTicket {
  id: string;
  ticketNumber: string;
  origin: string;
  destination: string;
  store: string;
  useFacilitatingStore?: boolean;
  useOriginFacilitating?: boolean;
  originFacilitatingStore?: string;
  originFacilitatingContactMobile?: string;
  originFacilitatingContactEmail?: string;
  originHandover?: HandoverDetails;
  useDestFacilitating?: boolean;
  destFacilitatingStore?: string;
  destFacilitatingContactMobile?: string;
  destFacilitatingContactEmail?: string;
  destHandover?: HandoverDetails;
  workflowStage?: WorkflowStage;
  closedAt?: string;
  cartons: number;
  properlyPacked: boolean;
  properlyMarked: boolean;
  remarks: string;
  status: TicketStatus;
  createdAt: string;
  createdBy: string;
  createdByEmployeeId?: string;
  createdByDesignation?: string;
  createdByMobile?: string;
  originEmployee?: EmployeeInfo;
  destinationEmployee?: EmployeeInfo;
  contactEmail?: string;
  contactMobile?: string;
  originContactMobile?: string;
  originContactEmail?: string;
  destinationContactMobile?: string;
  destinationContactEmail?: string;
  storeContactMobile?: string;
  storeContactEmail?: string;
  assignedDriver?: string;
  assignedDriverEmployeeId?: string;
  taskConfirmations?: TicketTaskConfirmations;
  stageLogs?: TicketLogEntry[];
  cancelledAt?: string;
  cancelledBy?: string;
  cancelReason?: string;
  previousStatus?: TicketStatus;
  previousWorkflowStage?: WorkflowStage;
}

export interface PortalUser {
  employeeId: string;
  username: string;
  fullName: string;
  email: string;
  mobile: string;
  designation: string;
  userType: UserRole;
  userTypeLabel?: string;
  location?: string;
  store?: string;
  vehicleNumber?: string;
  vehicleType?: string;
  licenseNumber?: string;
  notes?: string;
  password?: string;
  passwordChanged?: boolean;
  passwordUpdatedAt?: string;
  sheetDetails?: Record<string, string>;
  isActive: boolean;
}

export interface LocationItem {
  id: string;
  name: string;
  code?: string;
  region?: string;
}

export interface StoreItem {
  id: string;
  name: string;
  brand?: string;
  storeLocation?: string;
  status?: string;
  code?: string;
  email?: string;
  mobile?: string;
}

export interface UserSession {
  employeeId: string;
  username: string;
  fullName: string;
  email: string;
  mobile: string;
  designation?: string;
  role: UserRole;
  userTypeLabel?: string;
  location?: string;
  store?: string;
  password?: string;
  sheetDetails?: Record<string, string>;
  mustResetPassword?: boolean;
}

export type NotificationRecipientTarget =
  | 'all_involved'
  | 'admin'
  | 'origin'
  | 'origin_fac'
  | 'driver'
  | 'dest_fac'
  | 'destination';

export interface NotificationItem {
  id: string;
  ticketId?: string;
  ticketNumber?: string;
  title: string;
  message: string;
  recipientTarget?: NotificationRecipientTarget;
  recipientRole?: UserRole;
  recipientLocation?: string;
  recipientDestination?: string;
  recipientStore?: string;
  recipientOriginFacStore?: string;
  recipientDestFacStore?: string;
  recipientDriver?: string;
  recipientDriverEmployeeId?: string;
  recipientEmployeeId?: string;
  recipientUserName?: string;
  createdAt: string;
  read: boolean;
}

export interface GoogleSheetsConfig {
  /** Publicly shared Google Sheet URL (or Drive / CSV URL) used to read master lists */
  publicSheetUrl: string;
  /** Optional sheet tab names inside the Google Sheet workbook */
  locationsTab?: string;
  storesTab?: string;
  usersTab?: string;
  /** Optional separate public Sheet URL for users */
  usersSheetUrl?: string;
  /** Read mode for Store Contacts file: strictly Column F (store name) */
  storeColumnMode?: 'column_f' | 'auto';
  /** Optional Google Apps Script Web App URL for 2-way write sync */
  webAppUrl: string;
  /** Google Drive 'database' Spreadsheet ID (created/connected with Google sign-in) */
  databaseSpreadsheetId?: string;
  databaseSpreadsheetUrl?: string;
  databaseLastSaved?: string;
  databaseLastLoaded?: string;
  databaseAutoSync?: boolean;
  isConnected: boolean;
  lastSynced?: string;
  lastSyncSummary?: string;
  lastError?: string;
}
