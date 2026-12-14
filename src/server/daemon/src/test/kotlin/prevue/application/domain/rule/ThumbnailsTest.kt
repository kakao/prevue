package prevue.application.domain.rule

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test

class ThumbnailsTest {
    @Test fun `넓은 그림의 축소 좌표는 폭 비율로 원본 좌표가 된다`() {
        assertEquals(360, Thumbnails.original(240, 720))
        assertEquals(1080, Thumbnails.original(480, 1080))
        assertEquals(2, Thumbnails.original(1, 720))
    }

    @Test fun `480 이하 그림은 축소 그림이 원본이라 좌표를 바꾸지 않는다`() {
        assertEquals(240, Thumbnails.original(240, 480))
        assertEquals(100, Thumbnails.original(100, 300))
        assertEquals(100, Thumbnails.original(100, 0))
    }
}
