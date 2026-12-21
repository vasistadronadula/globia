// Auto-generated static route manifest for Vercel single-function Express router.
import h_0 from "./cancelDeletion.js";
import h_1 from "./checkIfNameChangeProgress.js";
import h_2 from "./checkNameChangeStatus.js";
import h_3 from "./checkUsername.js";
import h_4 from "./claimCountryStreak.js";
import h_5 from "./clues/getClue.js";
import h_6 from "./clues/getCluesCount.js";
import h_7 from "./clues/makeClue.js";
import h_8 from "./clues/rateClue.js";
import h_9 from "./country.js";
import h_10 from "./crazyAuth.js";
import h_11 from "./dailyChallenge/claimGuestProgress.js";
import h_12 from "./dailyChallenge/leaderboard.js";
import h_13 from "./dailyChallenge/locations.js";
import h_14 from "./dailyChallenge/results.js";
import h_15 from "./dailyChallenge/submit.js";
import h_16 from "./deleteAccount.js";
import h_17 from "./discourseSSO.js";
import h_18 from "./eloNoticeAck.js";
import h_19 from "./eloRank.js";
import h_20 from "./emailLogin.js";
import h_21 from "./emailVerify.js";
import h_22 from "./forumBridge.js";
import h_23 from "./gameDetails.js";
import h_24 from "./gameHistory.js";
import h_25 from "./getCountries.js";
import h_26 from "./googleAuth.js";
import h_27 from "./leaderboard.js";
import h_28 from "./map/action.js";
import h_29 from "./map/approveRejectMap.js";
import h_30 from "./map/count.js";
import h_31 from "./map/delete.js";
import h_32 from "./map/heartMap.js";
import h_33 from "./map/mapHome.js";
import h_34 from "./map/publicData.js";
import h_35 from "./map/searchMap.js";
import h_36 from "./map/sitemap.js";
import h_37 from "./mod/appealCredits.js";
import h_38 from "./mod/auditLogs.js";
import h_39 from "./mod/deleteUser.js";
import h_40 from "./mod/earnings.js";
import h_41 from "./mod/gameDetails.js";
import h_42 from "./mod/getReports.js";
import h_43 from "./mod/modActivity.js";
import h_44 from "./mod/nameReviewQueue.js";
import h_45 from "./mod/payouts.js";
import h_46 from "./mod/reviewNameChange.js";
import h_47 from "./mod/suspicious5k.js";
import h_48 from "./mod/takeAction.js";
import h_49 from "./mod/userLookup.js";
import h_50 from "./publicAccount.js";
import h_51 from "./publicProfile.js";
import h_52 from "./quizLeaderboard.js";
import h_53 from "./reportClientState.js";
import h_54 from "./setName.js";
import h_55 from "./stampShop.js";
import h_56 from "./storeGame.js";
import h_57 from "./submitFeedback.js";
import h_58 from "./submitNameChange.js";
import h_59 from "./submitReport.js";
import h_60 from "./support/decide.js";
import h_61 from "./support/emailChangeConfirm.js";
import h_62 from "./support/emailChangeStart.js";
import h_63 from "./support/exportData.js";
import h_64 from "./support/fileReport.js";
import h_65 from "./support/linkLoginStart.js";
import h_66 from "./support/lookupAccount.js";
import h_67 from "./support/pending.js";
import h_68 from "./support/requestStatus.js";
import h_69 from "./support/restoreCountryStreak.js";
import h_70 from "./support/scheduleDeletion.js";
import h_71 from "./updateCountryCode.js";
import h_72 from "./userModerationData.js";
import h_73 from "./userProgression.js";

export const ENDPOINT_ROUTES = [
  ["/api/cancelDeletion", h_0],
  ["/api/checkIfNameChangeProgress", h_1],
  ["/api/checkNameChangeStatus", h_2],
  ["/api/checkUsername", h_3],
  ["/api/claimCountryStreak", h_4],
  ["/api/clues/getClue", h_5],
  ["/api/clues/getCluesCount", h_6],
  ["/api/clues/makeClue", h_7],
  ["/api/clues/rateClue", h_8],
  ["/api/country", h_9],
  ["/api/crazyAuth", h_10],
  ["/api/dailyChallenge/claimGuestProgress", h_11],
  ["/api/dailyChallenge/leaderboard", h_12],
  ["/api/dailyChallenge/locations", h_13],
  ["/api/dailyChallenge/results", h_14],
  ["/api/dailyChallenge/submit", h_15],
  ["/api/deleteAccount", h_16],
  ["/api/discourseSSO", h_17],
  ["/api/eloNoticeAck", h_18],
  ["/api/eloRank", h_19],
  ["/api/emailLogin", h_20],
  ["/api/emailVerify", h_21],
  ["/api/forumBridge", h_22],
  ["/api/gameDetails", h_23],
  ["/api/gameHistory", h_24],
  ["/api/getCountries", h_25],
  ["/api/googleAuth", h_26],
  ["/api/leaderboard", h_27],
  ["/api/map/action", h_28],
  ["/api/map/approveRejectMap", h_29],
  ["/api/map/count", h_30],
  ["/api/map/delete", h_31],
  ["/api/map/heartMap", h_32],
  ["/api/map/mapHome", h_33],
  ["/api/map/publicData", h_34],
  ["/api/map/searchMap", h_35],
  ["/api/map/sitemap", h_36],
  ["/api/mod/appealCredits", h_37],
  ["/api/mod/auditLogs", h_38],
  ["/api/mod/deleteUser", h_39],
  ["/api/mod/earnings", h_40],
  ["/api/mod/gameDetails", h_41],
  ["/api/mod/getReports", h_42],
  ["/api/mod/modActivity", h_43],
  ["/api/mod/nameReviewQueue", h_44],
  ["/api/mod/payouts", h_45],
  ["/api/mod/reviewNameChange", h_46],
  ["/api/mod/suspicious5k", h_47],
  ["/api/mod/takeAction", h_48],
  ["/api/mod/userLookup", h_49],
  ["/api/publicAccount", h_50],
  ["/api/publicProfile", h_51],
  ["/api/quizLeaderboard", h_52],
  ["/api/reportClientState", h_53],
  ["/api/setName", h_54],
  ["/api/stampShop", h_55],
  ["/api/storeGame", h_56],
  ["/api/submitFeedback", h_57],
  ["/api/submitNameChange", h_58],
  ["/api/submitReport", h_59],
  ["/api/support/decide", h_60],
  ["/api/support/emailChangeConfirm", h_61],
  ["/api/support/emailChangeStart", h_62],
  ["/api/support/exportData", h_63],
  ["/api/support/fileReport", h_64],
  ["/api/support/linkLoginStart", h_65],
  ["/api/support/lookupAccount", h_66],
  ["/api/support/pending", h_67],
  ["/api/support/requestStatus", h_68],
  ["/api/support/restoreCountryStreak", h_69],
  ["/api/support/scheduleDeletion", h_70],
  ["/api/updateCountryCode", h_71],
  ["/api/userModerationData", h_72],
  ["/api/userProgression", h_73],
];
