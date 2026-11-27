import asyncio
from backend.lecture_sync.router import list_lectures

async def main():
    print("Executing list_lectures()...")
    res = await list_lectures()
    print("Done! Lectures count:", len(res.lectures))

if __name__ == "__main__":
    asyncio.run(main())
