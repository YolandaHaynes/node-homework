require("dotenv").config();
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL; // point to the test database!
const prisma = require("../db/prisma");
const waitForRouteHandlerCompletion = require("./waitForRouteHandlerCompletion");
const httpMocks = require("node-mocks-http");
const EventEmitter = require("events").EventEmitter;
const {
  index,
  show,
  create,
  update,
  deleteTask,
} = require("../controllers/taskController");

// a few useful globals
let user1 = null;
let user2 = null;
let saveRes = null;
let saveData = null;
let saveTaskId = null;

beforeAll(async () => {
  // clear database
  await prisma.task.deleteMany(); // delete all tasks
  await prisma.user.deleteMany(); // delete all users

  user1 = await prisma.user.create({
    data: {
      name: "Jane",
      email: "jane@sample.com",
      hashedPassword: "nonsense",
    },
  });

  user2 = await prisma.user.create({
    data: {
      name: "Alice",
      email: "alice@sample.com",
      hashedPassword: "nonsense",
    },
  });
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe("test creating tasks", () => {
  it("14. cant create a task without a user id", async () => {
    const req = httpMocks.createRequest({
      method: "POST",
      body: { title: "first task" },
    });

    saveRes = httpMocks.createResponse({
      eventEmitter: EventEmitter,
    });

    expect.assertions(1);

    try {
      await waitForRouteHandlerCompletion(create, req, saveRes);
    } catch (e) {
      expect(e.name).toBe("TypeError");
    }
  });

  it("15. cant create a task with a user id that does not exist", async () => {
    const req = httpMocks.createRequest({
      method: "POST",
      body: { title: "first task" },
    });

    req.user = { id: 99999999 };

    saveRes = httpMocks.createResponse({
      eventEmitter: EventEmitter,
    });

    expect.assertions(1);

    try {
      await waitForRouteHandlerCompletion(create, req, saveRes);
    } catch (e) {
      expect(e.name).toBe("PrismaClientKnownRequestError");
    }
  });
  it("16. can create a task with a valid user id", async () => {
    const req = httpMocks.createRequest({
      method: "POST",
      body: { title: "first task" },
    });
    req.user = { id: user1.id };

    saveRes = httpMocks.createResponse({
      eventEmitter: EventEmitter,
    });

    await waitForRouteHandlerCompletion(create, req, saveRes);

    expect(saveRes.statusCode).toBe(201);
  });

  it("17. returns the correct task title", () => {
    saveData = saveRes._getJSONData();

    expect(saveData.title).toBe("first task");
  });

  it("18. returns the correct isCompleted value", () => {
    expect(saveData.isCompleted).toBe(false);
  });

  it("19. does not return the user id", () => {
    saveTaskId = saveData.id;

    expect(saveData).not.toHaveProperty("userId");
  });

  describe("test getting created tasks", () => {
    it("20. cant get tasks without a user id", async () => {
      const req = httpMocks.createRequest({
        method: "GET",
      });

      saveRes = httpMocks.createResponse({
        eventEmitter: EventEmitter,
      });

      expect.assertions(1);

      try {
        await waitForRouteHandlerCompletion(index, req, saveRes);
      } catch (e) {
        expect(e.name).toBe("TypeError");
      }
    });

    it("21. can get tasks with a valid user id", async () => {
      const req = httpMocks.createRequest({
        method: "GET",
      });
      req.user = { id: user1.id };

      saveRes = httpMocks.createResponse({
        eventEmitter: EventEmitter,
      });

      await waitForRouteHandlerCompletion(index, req, saveRes);

      expect(saveRes.statusCode).toBe(200);
    });

    it("22. returns one task", () => {
      saveData = saveRes._getJSONData();

      expect(saveData.tasks.length).toBe(1);
    });

    it("23. returns the correct task title", () => {
      expect(saveData.tasks[0].title).toBe("first task");
    });

    it("24. does not return the user id", () => {
      expect(saveData.tasks[0]).not.toHaveProperty("userId");
    });

    it("25. returns 404 when a user has no tasks", async () => {
      const req = httpMocks.createRequest({
        method: "GET",
      });
      req.user = { id: user2.id };

      saveRes = httpMocks.createResponse({
        eventEmitter: EventEmitter,
      });

      await waitForRouteHandlerCompletion(index, req, saveRes);

      expect(saveRes.statusCode).toBe(404);
    });
    it("26. can retrieve a created task using show()", async () => {
      const req = httpMocks.createRequest({
        method: "GET",
      });

      req.params = { id: saveTaskId.toString() };
      req.user = { id: user1.id };

      saveRes = httpMocks.createResponse({
        eventEmitter: EventEmitter,
      });

      await waitForRouteHandlerCompletion(show, req, saveRes);

      expect(saveRes.statusCode).toBe(200);
    });

    it("27. user2 cannot retrieve user1's task", async () => {
      const req = httpMocks.createRequest({
        method: "GET",
      });

      req.params = { id: saveTaskId.toString() };
      req.user = { id: user2.id };

      saveRes = httpMocks.createResponse({
        eventEmitter: EventEmitter,
      });

      await waitForRouteHandlerCompletion(show, req, saveRes);

      expect(saveRes.statusCode).toBe(404);
    });

    describe("test updating and deleting tasks", () => {
      it("28. user1 can update a task", async () => {
        const req = httpMocks.createRequest({
          method: "PATCH",
          body: { isCompleted: true },
        });

        req.params = { id: saveTaskId.toString() };
        req.user = { id: user1.id };

        saveRes = httpMocks.createResponse({
          eventEmitter: EventEmitter,
        });

        await waitForRouteHandlerCompletion(update, req, saveRes);

        expect(saveRes.statusCode).toBe(200);
      });

      it("28b. user1 can uncheck a completed task", async () => {
        const req = httpMocks.createRequest({
          method: "PATCH",
          body: { isCompleted: false },
        });

        req.params = { id: saveTaskId.toString() };
        req.user = { id: user1.id };

        saveRes = httpMocks.createResponse({
          eventEmitter: EventEmitter,
        });

        await waitForRouteHandlerCompletion(update, req, saveRes);

        expect(saveRes.statusCode).toBe(200);

        const responseData = saveRes._getJSONData();
        expect(responseData.isCompleted).toBe(false);

        // Verify the database saved the change
        const updatedTask = await prisma.task.findUnique({
          where: {
            id_userId: {
              id: saveTaskId,
              userId: user1.id,
            },
          },
        });

        expect(updatedTask.isCompleted).toBe(false);
      });

      it("29. user2 cannot update user1's task", async () => {
        const req = httpMocks.createRequest({
          method: "PATCH",
          body: { isCompleted: false },
        });

        req.params = { id: saveTaskId.toString() };
        req.user = { id: user2.id };

        saveRes = httpMocks.createResponse({
          eventEmitter: EventEmitter,
        });

        await waitForRouteHandlerCompletion(update, req, saveRes);

        expect(saveRes.statusCode).toBe(404);
      });

      it("30. user2 cannot delete user1's task", async () => {
        const req = httpMocks.createRequest({
          method: "DELETE",
        });

        req.params = { id: saveTaskId.toString() };
        req.user = { id: user2.id };

        saveRes = httpMocks.createResponse({
          eventEmitter: EventEmitter,
        });

        await waitForRouteHandlerCompletion(deleteTask, req, saveRes);

        expect(saveRes.statusCode).toBe(404);
      });

      it("31. user1 can delete their task", async () => {
        const req = httpMocks.createRequest({
          method: "DELETE",
        });

        req.params = { id: saveTaskId.toString() };
        req.user = { id: user1.id };

        saveRes = httpMocks.createResponse({
          eventEmitter: EventEmitter,
        });

        await waitForRouteHandlerCompletion(deleteTask, req, saveRes);

        expect(saveRes.statusCode).toBe(200);
      });

      it("32. user1 now gets 404 when retrieving tasks", async () => {
        const req = httpMocks.createRequest({
          method: "GET",
        });

        req.user = { id: user1.id };

        saveRes = httpMocks.createResponse({
          eventEmitter: EventEmitter,
        });

        await waitForRouteHandlerCompletion(index, req, saveRes);

        expect(saveRes.statusCode).toBe(404);
      });
    });
  });
});
