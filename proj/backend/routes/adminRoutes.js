// Admin-only routes: staff invitations, staff accounts, monitoring.
const express = require("express");
const router = express.Router();
const { verifyToken, isAdmin } = require("../middleware/auth");
const admin = require("../controllers/adminStaffController");

router.use(verifyToken, isAdmin);

router.post("/staff/invites", admin.createInvite);
router.get("/staff/invites", admin.listInvites);
router.post("/staff/invites/:id/revoke", admin.revokeInvite);

router.get("/staff", admin.listStaff);
router.post("/staff/:id/deactivate", admin.deactivate);
router.post("/staff/:id/reactivate", admin.reactivate);
router.post("/staff/:id/revoke", admin.revoke);

router.get("/staff-activity", admin.activity);
router.get("/support-overview", admin.supportOverview);

module.exports = router;
