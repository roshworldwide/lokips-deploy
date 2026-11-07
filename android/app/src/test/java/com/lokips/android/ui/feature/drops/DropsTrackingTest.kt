package com.lokips.android.ui.feature.drops

import com.lokips.android.core.network.ApiError
import java.io.IOException
import java.net.SocketTimeoutException
import org.junit.Assert.assertEquals
import org.junit.Test

/** The names and enums the Drops events send must be the ones `backend/src/lib/analytics/catalogue.ts` accepts. */
class DropsTrackingTest {
    @Test fun `a ring reports its type and id`() {
        assertEquals("mine", DropsTracking.ringType(ViewerRoute.Mine))
        assertEquals("person", DropsTracking.ringType(ViewerRoute.Person("u1")))
        assertEquals("event", DropsTracking.ringType(ViewerRoute.Event("e1")))
        assertEquals("me-id", DropsTracking.ringId(ViewerRoute.Mine, "me-id"))
        assertEquals("u1", DropsTracking.ringId(ViewerRoute.Person("u1"), "me-id"))
        assertEquals("e1", DropsTracking.ringId(ViewerRoute.Event("e1"), "me-id"))
    }

    @Test fun `size is megabytes to two places, zero when unknown`() {
        assertEquals(0.0, DropsTracking.megabytes(null), 0.0)
        assertEquals(1.5, DropsTracking.megabytes(1_572_864L), 0.0)
        assertEquals(4.2, DropsTracking.megabytes(4_404_019L), 0.0)
    }

    @Test fun `an upload failure is network, timeout or server`() {
        assertEquals("timeout", DropsTracking.uploadFailureReason(SocketTimeoutException()))
        assertEquals("timeout", DropsTracking.uploadFailureReason(ApiError.Network(SocketTimeoutException())))
        assertEquals("network", DropsTracking.uploadFailureReason(IOException("Couldn't read that file.")))
        assertEquals("network", DropsTracking.uploadFailureReason(ApiError.Network(IOException())))
        assertEquals("server", DropsTracking.uploadFailureReason(ApiError.Server(500, "boom", null)))
        assertEquals("server", DropsTracking.uploadFailureReason(IllegalStateException()))
    }

    @Test fun `the options sheet names the follow row by what it said`() {
        assertEquals("view_profile", DropsTracking.optionAction(DropOption.VIEW_PROFILE, DropFollowState.NONE))
        assertEquals("follow", DropsTracking.optionAction(DropOption.FOLLOW, DropFollowState.NONE))
        assertEquals("unfollow", DropsTracking.optionAction(DropOption.FOLLOW, DropFollowState.FOLLOWING))
        assertEquals("cancel_request", DropsTracking.optionAction(DropOption.FOLLOW, DropFollowState.REQUESTED))
        assertEquals("report", DropsTracking.optionAction(DropOption.REPORT, null))
        assertEquals("delete_drop", DropsTracking.optionAction(DropOption.DELETE_DROP, null))
        assertEquals("delete_event", DropsTracking.optionAction(DropOption.DELETE_EVENT, null))
    }
}
