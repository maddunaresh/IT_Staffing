"""Marketing module: one router for everything under /marketing.

- submissions.py : AddSubmission, GetSubmissions, GetSubmissionById, UpdateSubmission, ...
- reports.py     : GetSubmissionSummary, GetMarketerStatistics, ...
- masters.py     : GetSkills, AddSkill, GetClients, AddClient, GetVendors, AddVendor
- interviews.py  : (to be added) AddInterview, GetInterviews, ...
"""

from fastapi import APIRouter

from app.modules.marketing import masters, reports, submissions

router = APIRouter(prefix="/marketing")
router.include_router(submissions.router)
router.include_router(reports.router)
router.include_router(masters.router)