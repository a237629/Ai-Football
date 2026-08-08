import { Controller, Get, Post } from "@nestjs/common";
import { DataSourceService } from "./data-source.service";

@Controller("data-providers")
export class DataSourceController {
  constructor(private readonly dataSourceService: DataSourceService) {}

  @Get()
  findAll() { return this.dataSourceService.findAll(); }

  @Post("test")
  test() { return this.dataSourceService.test(); }

  @Get("api-football/test")
  testApiFootball() { return this.dataSourceService.testApiFootball(); }
}
