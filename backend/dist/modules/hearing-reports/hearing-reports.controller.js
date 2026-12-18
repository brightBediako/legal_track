"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.HearingReportsController = void 0;
const common_1 = require("@nestjs/common");
const current_user_decorator_1 = require("../../common/decorators/current-user.decorator");
const roles_decorator_1 = require("../../common/decorators/roles.decorator");
const role_enum_1 = require("../../common/enums/role.enum");
const jwt_auth_guard_1 = require("../../common/guards/jwt-auth.guard");
const roles_guard_1 = require("../../common/guards/roles.guard");
const create_hearing_report_dto_1 = require("./dto/create-hearing-report.dto");
const update_hearing_report_dto_1 = require("./dto/update-hearing-report.dto");
const hearing_reports_service_1 = require("./hearing-reports.service");
let HearingReportsController = class HearingReportsController {
    constructor(reports) {
        this.reports = reports;
    }
    list(caseId, user) {
        return this.reports.listForCase(caseId, { userId: user?.sub, role: user?.role });
    }
    create(caseId, body, user) {
        return this.reports.create(caseId, body, { userId: user?.sub, role: user?.role });
    }
    getById(id, user) {
        return this.reports.getById(id, { userId: user?.sub, role: user?.role });
    }
    update(id, body, user) {
        return this.reports.update(id, body, { userId: user?.sub, role: user?.role });
    }
    publish(id, user) {
        return this.reports.publish(id, { userId: user?.sub, role: user?.role });
    }
    remove(id, user) {
        return this.reports.remove(id, { userId: user?.sub, role: user?.role });
    }
};
exports.HearingReportsController = HearingReportsController;
__decorate([
    (0, common_1.Get)('cases/:caseId/hearing-reports'),
    (0, roles_decorator_1.Roles)(role_enum_1.Role.admin, role_enum_1.Role.lawyer, role_enum_1.Role.clerk, role_enum_1.Role.client),
    __param(0, (0, common_1.Param)('caseId')),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object]),
    __metadata("design:returntype", void 0)
], HearingReportsController.prototype, "list", null);
__decorate([
    (0, common_1.Post)('cases/:caseId/hearing-reports'),
    (0, roles_decorator_1.Roles)(role_enum_1.Role.admin, role_enum_1.Role.lawyer),
    __param(0, (0, common_1.Param)('caseId')),
    __param(1, (0, common_1.Body)()),
    __param(2, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, create_hearing_report_dto_1.CreateHearingReportDto, Object]),
    __metadata("design:returntype", void 0)
], HearingReportsController.prototype, "create", null);
__decorate([
    (0, common_1.Get)('hearing-reports/:id'),
    (0, roles_decorator_1.Roles)(role_enum_1.Role.admin, role_enum_1.Role.lawyer, role_enum_1.Role.clerk, role_enum_1.Role.client),
    __param(0, (0, common_1.Param)('id')),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object]),
    __metadata("design:returntype", void 0)
], HearingReportsController.prototype, "getById", null);
__decorate([
    (0, common_1.Patch)('hearing-reports/:id'),
    (0, roles_decorator_1.Roles)(role_enum_1.Role.admin, role_enum_1.Role.lawyer),
    __param(0, (0, common_1.Param)('id')),
    __param(1, (0, common_1.Body)()),
    __param(2, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, update_hearing_report_dto_1.UpdateHearingReportDto, Object]),
    __metadata("design:returntype", void 0)
], HearingReportsController.prototype, "update", null);
__decorate([
    (0, common_1.Post)('hearing-reports/:id/publish'),
    (0, common_1.HttpCode)(200),
    (0, roles_decorator_1.Roles)(role_enum_1.Role.admin, role_enum_1.Role.lawyer),
    __param(0, (0, common_1.Param)('id')),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object]),
    __metadata("design:returntype", void 0)
], HearingReportsController.prototype, "publish", null);
__decorate([
    (0, common_1.Delete)('hearing-reports/:id'),
    (0, roles_decorator_1.Roles)(role_enum_1.Role.admin, role_enum_1.Role.lawyer),
    __param(0, (0, common_1.Param)('id')),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object]),
    __metadata("design:returntype", void 0)
], HearingReportsController.prototype, "remove", null);
exports.HearingReportsController = HearingReportsController = __decorate([
    (0, common_1.Controller)(),
    (0, common_1.UseGuards)(jwt_auth_guard_1.JwtAuthGuard, roles_guard_1.RolesGuard),
    __metadata("design:paramtypes", [hearing_reports_service_1.HearingReportsService])
], HearingReportsController);
