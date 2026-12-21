import { randomBytes } from "node:crypto";
import { WpAccountService } from "../services/wp-account.service";
import { WpAccountRepository } from "../repositories/wp-account.repository";
import { CustomerFeedbackRepository } from "../repositories/customer-feedback.repository";
import { CustomerFeedbackService } from "../services/customer-feedback.service";
import { MarketingController } from "../controllers/marketing.controller";
import { FreightRatesController } from "../controllers/freight-rates.controller";
import { KpiController } from "../controllers/kpi.controller";
import { PostgresKpiRepository } from "../adapters/postgres/kpi.repository";
import { PostgresSalesReportRepository } from "../adapters/postgres/sales-report.repository";
import { SalesReportController } from "../controllers/sales-report.controller";
import { PostgresTrainingRepository } from "../adapters/postgres/training.repository";
import { PostgresExchangeRatesRepository } from "../adapters/postgres/exchange-rates.repository";
import { PostgresTargetsRepository } from "../adapters/postgres/targets.repository";
import { TargetsController } from "../controllers/targets.controller";
import type { RequestHandler } from "express";
import type { Env } from "../config/env";
import { DriveStorage } from "../adapters/google-drive/storage";
import { cloudinaryConfigFromParts, ensureCloudinary } from "../adapters/cloudinary/upload";
import { getPostgresPool } from "../adapters/postgres/pool";
import { PostgresSalesPermissionsRepository } from "../adapters/postgres/sales-permissions.repository";
import { PostgresCrmRepository } from "../adapters/postgres/crm.repository";
import { PostgresCrmImportStore } from "../adapters/postgres/crm-import.store";
import { PostgresAssignmentRepository } from "../adapters/postgres/chia-don.repository";
import { PostgresDataLanhRepository } from "../adapters/postgres/data-lanh.repository";
import { PostgresDeXuatRepository } from "../adapters/postgres/de-xuat.repository";
import { PostgresKeToanRepository } from "../adapters/postgres/ke-toan.repository";
import { PostgresNotificationRepository } from "../adapters/postgres/notification.repository";
import { AuthController } from "../controllers/auth.controller";
import { CrmController } from "../controllers/crm.controller";
import { AssignmentController } from "../controllers/chia-don.controller";
import { DataLanhController } from "../controllers/data-lanh.controller";
import { DeXuatController } from "../controllers/de-xuat.controller";
import { HealthController } from "../controllers/health.controller";
import { KeToanController } from "../controllers/ke-toan.controller";
import { NotificationController } from "../controllers/notification.controller";
import { SecurityController } from "../controllers/security.controller";
import { UploadController } from "../controllers/upload.controller";
import { UserAdminController } from "../controllers/user-admin.controller";
import { createSessionCookies } from "../lib/cookies";
import { createAuthenticate } from "../middlewares/authenticate";
import { createCsrfGuard, type CsrfGuard } from "../middlewares/csrf";
import { createRepositories } from "../repositories/create-repositories";
import { AuthService } from "../services/auth.service";
import { CrmService } from "../services/crm.service";
import { CrmImportService } from "../services/crm-import.service";
import { HealthService } from "../services/health.service";
import { KeToanService } from "../services/ke-toan.service";
import { NotificationService } from "../services/notification.service";
import { ScryptPasswordHasher } from "../services/password.service";
import { UserAdminService } from "../services/user-admin.service";

/**
 * Composition root. Đây là nơi duy nhất tạo adapter và tiêm vào service.
 * Controller và service không tự new repository.
 */
export interface AppContainer {
  wpAccounts: WpAccountService;
  customerFeedback: CustomerFeedbackService;
  marketingController: MarketingController;
  freightRatesController: FreightRatesController;
  kpiController: KpiController;
  salesReportController: SalesReportController;
  targetsController: TargetsController;
  env: Env;
  exchangeRates: PostgresExchangeRatesRepository | null;
  training: PostgresTrainingRepository | null;
  authController: AuthController;
  healthController: HealthController;
  securityController: SecurityController;
  salesPermissions: PostgresSalesPermissionsRepository | null;
  userAdminController: UserAdminController;
  crmController: CrmController;
  dataLanhController: DataLanhController;
  assignmentController: AssignmentController;
  deXuatController: DeXuatController;
  keToanController: KeToanController;
  notificationController: NotificationController;
  uploadController: UploadController;
  authenticate: RequestHandler;
  csrf: CsrfGuard;
  close(): Promise<void>;
}

export async function createContainer(env: Env): Promise<AppContainer> {
  const repositories = await createRepositories(env);
  const passwords = new ScryptPasswordHasher();
  const dummyHash = await passwords.hash(randomBytes(16).toString("hex"));
  const auth = new AuthService(repositories.users, repositories.sessions, passwords, dummyHash);
  const cookies = createSessionCookies(env);
  const csrf = createCsrfGuard(env);
  const pool = env.DB_PROVIDER === "postgres" ? getPostgresPool(env) : null;
  const kpis = pool ? new PostgresKpiRepository(pool) : null;
  const targets = pool ? new PostgresTargetsRepository(pool) : null;
  const exchangeRates = pool ? new PostgresExchangeRatesRepository(pool) : null;
  const cloudinary = cloudinaryConfigFromParts({
    cloudName: env.CLOUDINARY_CLOUD_NAME,
    apiKey: env.CLOUDINARY_API_KEY,
    apiSecret: env.CLOUDINARY_API_SECRET,
    uploadFolder: env.CLOUDINARY_UPLOAD_FOLDER,
  });
  if (cloudinary) ensureCloudinary(cloudinary);
  const drive = env.DRIVE_STORAGE_ENDPOINT && env.DRIVE_STORAGE_TOKEN && env.DRIVE_STORAGE_ORIGIN
    ? new DriveStorage({
      endpoint: env.DRIVE_STORAGE_ENDPOINT, token: env.DRIVE_STORAGE_TOKEN,
      origin: env.DRIVE_STORAGE_ORIGIN, signingSecret: env.SESSION_SECRET,
    }) : undefined;
  const training = pool ? new PostgresTrainingRepository(pool, cloudinary, drive) : null;
  const crm = pool ? new PostgresCrmRepository(pool, cloudinary, drive) : null;
  const assignment = pool ? new PostgresAssignmentRepository(pool) : null;
  const notifications = pool ? new PostgresNotificationRepository(pool) : null;
  const notificationService = new NotificationService(notifications);
  const wpAccounts = new WpAccountService(pool ? new WpAccountRepository(pool) : null, env, notificationService);
  const crmService = new CrmService(crm, notificationService,
    crm && pool ? new CrmImportService(crm, new PostgresCrmImportStore(pool)) : null, assignment, wpAccounts, exchangeRates);
  return {
    marketingController: new MarketingController(pool),
    freightRatesController: new FreightRatesController(pool),
    kpiController: new KpiController(kpis),
    salesReportController: new SalesReportController(pool ? new PostgresSalesReportRepository(pool) : null, kpis, targets),
    targetsController: new TargetsController(targets),
    env,
    exchangeRates,
    training,
    wpAccounts,
    customerFeedback: new CustomerFeedbackService(pool ? new CustomerFeedbackRepository(pool) : null, crmService, notificationService),
    authController: new AuthController(auth, cookies),
    healthController: new HealthController(new HealthService(repositories.users)),
    securityController: new SecurityController(csrf.issue),
    salesPermissions: pool ? new PostgresSalesPermissionsRepository(pool) : null,
    userAdminController: new UserAdminController(new UserAdminService(repositories.users, passwords, repositories.sessions)),
    crmController: new CrmController(crmService),
    assignmentController: new AssignmentController(assignment, notificationService),
    dataLanhController: new DataLanhController(pool ? new PostgresDataLanhRepository(pool) : null, notificationService),
    deXuatController: new DeXuatController(pool ? new PostgresDeXuatRepository(pool) : null, notificationService),
    keToanController: new KeToanController(new KeToanService(pool ? new PostgresKeToanRepository(pool) : null), (lane, id) => crmService.findQuoteAnyDesk(lane, id)),
    notificationController: new NotificationController(notificationService),
    uploadController: new UploadController(cloudinary, drive),
    authenticate: createAuthenticate(env, repositories.users, repositories.sessions),
    csrf,
    close: () => repositories.close(),
  };
}
